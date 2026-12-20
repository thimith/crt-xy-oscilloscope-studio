"""Real-time Google GNM v4.0 (OPENXR_HEAD) -> CRT-XY Oscilloscope WebSocket Bridge.

Streams clean, ordered 3D anatomical vector contours (face silhouette, contour ribs,
brows, eyelids, irises, pupils, nose, lips, teeth, tongue) at 60+ FPS over localhost
WebSocket (ws://127.0.0.1:4176).

Supports:
- Live ARKit/OpenXR 52 blendshapes + 3D head pose streamed from CRT-XY's webcam tracker
  (zero Windows camera-lock conflict; <4ms per frame on GNM PyTorch).
- Optional standalone RTX 2070 WebGPU GLR-Small (EDGE_XXS, 70+ FPS) tracker via --cam.
- Built-in smooth idle blink/look animation when webcam tracking is paused.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import math
import os
import struct
import sys
import time
from typing import Any

import numpy as np
import torch
import websockets

from gnm.shape import gnm_pytorch

HEAD_CENTER_Y = 0.258
HEAD_CENTER_Z = 0.030
NORM_SCALE = 0.84 / 0.165


def build_group_mask(gnm: gnm_pytorch.GNM, names: list[str]) -> np.ndarray:
    """Boolean vertex mask covering union of named GNM vertex groups."""
    vg = np.asarray(gnm.vertex_groups)
    mask = np.zeros(gnm.num_vertices, dtype=bool)
    for name in names:
        if name in gnm.vertex_group_names:
            idx = gnm.vertex_group_names.index(name)
            mask |= vg[idx] > 0.5
    return mask


def _extract_boundary_edges(quads: np.ndarray, vert_mask: np.ndarray) -> list[tuple[int, int]]:
    """Returns edges shared by exactly 1 quad whose endpoints belong to `vert_mask`."""
    edge_counts: dict[tuple[int, int], int] = {}
    for q in quads:
        vs = [int(q[0]), int(q[1]), int(q[2]), int(q[3])]
        if not all(vert_mask[v] for v in vs):
            continue
        for i in range(4):
            a, b = vs[i], vs[(i + 1) & 3]
            e = (a, b) if a < b else (b, a)
            edge_counts[e] = edge_counts.get(e, 0) + 1
    return [e for e, cnt in edge_counts.items() if cnt == 1]


def _extract_contour_grid_edges(
    quads: np.ndarray,
    v0: np.ndarray,
    vert_mask: np.ndarray,
    stride: int = 4,
    z_min: float = -0.2,
) -> list[tuple[int, int]]:
    """Selects clean horizontal/vertical quad-topology contour ribs across a face mask."""
    # Walk quad rows/cols smoothly by grouping edge midpoints by Y and X bands
    valid = []
    seen = set()
    for q in quads:
        vs = [int(q[0]), int(q[1]), int(q[2]), int(q[3])]
        if not all(vert_mask[v] and v0[v, 2] > z_min for v in vs):
            continue
        for i in range(4):
            a, b = vs[i], vs[(i + 1) & 3]
            e = (a, b) if a < b else (b, a)
            if e in seen:
                continue
            seen.add(e)
            pa, pb = v0[a], v0[b]
            dx = abs(float(pb[0] - pa[0]))
            dy = abs(float(pb[1] - pa[1]))
            mid_y = float(pa[1] + pb[1]) * 0.5
            mid_x = float(pa[0] + pb[0]) * 0.5
            # Horizontal scan contour rings (~every 10-12mm) + central nose/brow vertical symmetry & cheek ribs
            row_band = int(round(mid_y * 1000.0 / (stride * 3.0)))
            on_horiz = dx >= dy * 0.75 and abs(mid_y * 1000.0 - row_band * stride * 3.0) < 2.2
            col_band = int(round(mid_x * 1000.0 / (stride * 4.5)))
            on_vert = dy > dx * 1.15 and abs(mid_x * 1000.0 - col_band * stride * 4.5) < 2.0 and mid_y > 0.17
            if on_horiz or on_vert:
                valid.append(e)
    return valid


def _chain_edges_greedy(edges: list[tuple[int, int]], max_points: int = 3800) -> tuple[np.ndarray, np.ndarray]:
    """Chains undirected edges into minimal-jump continuous beam paths."""
    unique_edges = list(dict.fromkeys((min(a, b), max(a, b)) for a, b in edges if a != b))
    adj: dict[int, list[tuple[int, int]]] = {}
    for ei, (a, b) in enumerate(unique_edges):
        adj.setdefault(a, []).append((b, ei))
        adj.setdefault(b, []).append((a, ei))

    used = [False] * len(unique_edges)
    out_verts: list[int] = []
    out_jumps: list[int] = []

    for start_ei, (ca, cb) in enumerate(unique_edges):
        if used[start_ei]:
            continue
        used[start_ei] = True
        out_verts.append(ca)
        out_jumps.append(1)
        out_verts.append(cb)
        out_jumps.append(0)
        head = cb
        while True:
            picked = None
            for nxt, ei in adj.get(head, ()):
                if not used[ei]:
                    picked = (nxt, ei)
                    break
            if picked is None:
                break
            nxt, ei = picked
            used[ei] = True
            out_verts.append(nxt)
            out_jumps.append(0)
            head = nxt
        if len(out_verts) >= max_points:
            break

    if out_jumps:
        out_jumps[0] = 1
    return np.asarray(out_verts, dtype=np.int64), np.asarray(out_jumps, dtype=np.uint8)


def _extract_all_mask_edges(quads: np.ndarray, vert_mask: np.ndarray) -> list[tuple[int, int]]:
    """Extracts every unique quad wireframe edge whose endpoints lie inside `vert_mask`."""
    edges: list[tuple[int, int]] = []
    seen = set()
    for q in quads:
        vs = [int(q[0]), int(q[1]), int(q[2]), int(q[3])]
        if not all(vert_mask[v] for v in vs):
            continue
        for i in range(4):
            a, b = vs[i], vs[(i + 1) & 3]
            e = (a, b) if a < b else (b, a)
            if e not in seen:
                seen.add(e)
                edges.append(e)
    return edges


def _build_full_cloud_topology(v0: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Orders all 17,821 GNM vertices into horizontal scanline bands for 3D clouds & Rutt-Etra."""
    n = int(v0.shape[0])
    ys = v0[:, 1]
    xs = v0[:, 0]
    row_bin = np.round((ys - ys.min()) / 0.0045).astype(np.int64)
    # Boustrophedon ordering per horizontal slice keeps CRT beam retrace jumps short
    order_keys = np.lexsort((np.where(row_bin % 2 == 1, -xs, xs), row_bin))
    jumps = np.zeros(n, dtype=np.uint8)
    sorted_rows = row_bin[order_keys]
    jumps[0] = 1
    if n > 1:
        jumps[1:] = (sorted_rows[1:] != sorted_rows[:-1]).astype(np.uint8)
    return order_keys.astype(np.int64), jumps


def build_gnm_scope_topology(gnm: gnm_pytorch.GNM, detail: str = "clean") -> dict[str, Any]:
    """Builds ordered 3D vector contour vertex index chain + jump mask for GNM Head."""
    quads = np.asarray(gnm.quads, dtype=np.int64)
    v0 = gnm.template_vertex_positions.detach().cpu().numpy()

    if detail == "full_cloud":
        vert_indices, jumps = _build_full_cloud_topology(v0)
        return {
            "detail": detail,
            "vert_indices": vert_indices,
            "jumps": jumps,
            "count": int(len(vert_indices)),
        }

    edges: list[tuple[int, int]] = []
    # Core high-clarity facial features always included
    for group in (
        ["upper_lip"],
        ["lower_lip"],
        ["eye_sockets"],
        ["irises"],
        ["pupils"],
        ["tongue"],
    ):
        mask = build_group_mask(gnm, group)
        edges.extend(_extract_boundary_edges(quads, mask))

    # Teeth outer rim + brows + nose perimeter
    if detail != "minimal":
        edges.extend(_extract_boundary_edges(quads, build_group_mask(gnm, ["teeth"])))
        for region in (["left_brow_region"], ["right_brow_region"], ["nose_region"]):
            edges.extend(_extract_boundary_edges(quads, build_group_mask(gnm, region)))

    # Jaw / face mask perimeter + sculptural CRT wireframe contours
    face_mask = build_group_mask(gnm, ["hockey_mask"])
    edges.extend(_extract_boundary_edges(quads, face_mask))

    if detail == "dense_mesh":
        # Complete dense quad topology across entire face, lips, eyes, teeth, and tongue
        dense_mask = build_group_mask(
            gnm,
            ["hockey_mask", "upper_lip", "lower_lip", "eye_sockets", "irises", "pupils", "teeth", "tongue"],
        )
        edges.extend(_extract_all_mask_edges(quads, dense_mask))
        edges.extend(_extract_boundary_edges(quads, build_group_mask(gnm, ["ears"])))
        max_pts = 18000
    elif detail == "full":
        head_mask = build_group_mask(gnm, ["skin_exterior"])
        edges.extend(_extract_contour_grid_edges(quads, v0, head_mask, stride=4, z_min=-0.12))
        edges.extend(_extract_boundary_edges(quads, build_group_mask(gnm, ["ears"])))
        max_pts = 4400
    elif detail == "minimal":
        edges.extend(_extract_contour_grid_edges(quads, v0, face_mask, stride=7, z_min=0.05))
        max_pts = 1800
    else:
        edges.extend(_extract_contour_grid_edges(quads, v0, face_mask, stride=4, z_min=0.02))
        max_pts = 3200

    vert_indices, jumps = _chain_edges_greedy(edges, max_points=max_pts)
    return {
        "detail": detail,
        "vert_indices": vert_indices,
        "jumps": jumps,
        "count": int(len(vert_indices)),
    }


_SUBTLE_EXPRESSION_BOOST = {
    "cheek_puff_l": 1.6,
    "cheek_puff_r": 1.6,
    "cheek_raiser_l": 1.6,
    "cheek_raiser_r": 1.6,
    "brow_lowerer_l": 1.7,
    "brow_lowerer_r": 1.7,
    "inner_brow_raiser_l": 1.65,
    "inner_brow_raiser_r": 1.65,
    "outer_brow_raiser_l": 1.65,
    "outer_brow_raiser_r": 1.65,
    "dimpler_l": 1.65,
    "dimpler_r": 1.65,
    "nose_wrinkler_l": 1.55,
    "nose_wrinkler_r": 1.55,
    "chin_raiser_b": 1.45,
    "chin_raiser_t": 1.45,
    "eyes_closed_l": 1.2,
    "eyes_closed_r": 1.2,
    "lid_tightener_l": 1.45,
    "lid_tightener_r": 1.45,
    "upper_lid_raiser_l": 1.5,
    "upper_lid_raiser_r": 1.5,
    "jaw_drop": 1.3,
    "jaw_thrust": 1.5,
    "jaw_sideways_left": 1.6,
    "jaw_sideways_right": 1.6,
    "lip_corner_puller_l": 1.4,
    "lip_corner_puller_r": 1.4,
    "lip_corner_depressor_l": 1.5,
    "lip_corner_depressor_r": 1.5,
    "lip_pucker_l": 1.45,
    "lip_pucker_r": 1.45,
    "lip_funneler_lb": 1.35,
    "lip_funneler_lt": 1.35,
    "lip_funneler_rb": 1.35,
    "lip_funneler_rt": 1.35,
    "lip_stretcher_l": 1.45,
    "lip_stretcher_r": 1.45,
    "lower_lip_depressor_l": 1.45,
    "lower_lip_depressor_r": 1.45,
    "upper_lip_raiser_l": 1.45,
    "upper_lip_raiser_r": 1.45,
}


def _map_arkit_to_openxr(
    arkit: dict[str, float], exp_names: list[str], expr_gain: float = 1.65
) -> np.ndarray:
    """Maps 52 MediaPipe/ARKit blendshapes onto GNM's 68 OpenXR expression basis."""
    g = lambda k: float(arkit.get(k, 0.0))

    raw_oxr = {
        "brow_lowerer_l": g("browDownLeft"),
        "brow_lowerer_r": g("browDownRight"),
        "inner_brow_raiser_l": g("browInnerUp"),
        "inner_brow_raiser_r": g("browInnerUp"),
        "outer_brow_raiser_l": g("browOuterUpLeft"),
        "outer_brow_raiser_r": g("browOuterUpRight"),
        "cheek_puff_l": g("cheekPuff"),
        "cheek_puff_r": g("cheekPuff"),
        "cheek_raiser_l": g("cheekSquintLeft"),
        "cheek_raiser_r": g("cheekSquintRight"),
        "eyes_closed_l": g("eyeBlinkLeft"),
        "eyes_closed_r": g("eyeBlinkRight"),
        "lid_tightener_l": g("eyeSquintLeft"),
        "lid_tightener_r": g("eyeSquintRight"),
        "upper_lid_raiser_l": g("eyeWideLeft"),
        "upper_lid_raiser_r": g("eyeWideRight"),
        "eyes_look_up_l": g("eyeLookUpLeft"),
        "eyes_look_up_r": g("eyeLookUpRight"),
        "eyes_look_down_l": g("eyeLookDownLeft"),
        "eyes_look_down_r": g("eyeLookDownRight"),
        "eyes_look_left_l": g("eyeLookOutLeft"),
        "eyes_look_right_l": g("eyeLookInLeft"),
        "eyes_look_left_r": g("eyeLookInRight"),
        "eyes_look_right_r": g("eyeLookOutRight"),
        "jaw_drop": g("jawOpen"),
        "jaw_thrust": g("jawForward"),
        "jaw_sideways_left": g("jawLeft"),
        "jaw_sideways_right": g("jawRight"),
        "lip_corner_puller_l": g("mouthSmileLeft"),
        "lip_corner_puller_r": g("mouthSmileRight"),
        "lip_corner_depressor_l": g("mouthFrownLeft"),
        "lip_corner_depressor_r": g("mouthFrownRight"),
        "lip_pucker_l": g("mouthPucker"),
        "lip_pucker_r": g("mouthPucker"),
        "lip_funneler_lb": g("mouthFunnel"),
        "lip_funneler_lt": g("mouthFunnel"),
        "lip_funneler_rb": g("mouthFunnel"),
        "lip_funneler_rt": g("mouthFunnel"),
        "lips_toward": g("mouthClose") * 0.65,
        "mouth_left": g("mouthLeft"),
        "mouth_right": g("mouthRight"),
        "dimpler_l": g("mouthDimpleLeft"),
        "dimpler_r": g("mouthDimpleRight"),
        "lip_stretcher_l": g("mouthStretchLeft"),
        "lip_stretcher_r": g("mouthStretchRight"),
        "lip_pressor_l": g("mouthPressLeft"),
        "lip_pressor_r": g("mouthPressRight"),
        "lip_tightener_l": g("mouthPressLeft") * 0.55 + g("mouthPucker") * 0.3,
        "lip_tightener_r": g("mouthPressRight") * 0.55 + g("mouthPucker") * 0.3,
        "lip_suck_lb": g("mouthRollLower"),
        "lip_suck_rb": g("mouthRollLower"),
        "lip_suck_lt": g("mouthRollUpper"),
        "lip_suck_rt": g("mouthRollUpper"),
        "chin_raiser_b": g("mouthShrugLower"),
        "chin_raiser_t": g("mouthShrugUpper"),
        "lower_lip_depressor_l": g("mouthLowerDownLeft"),
        "lower_lip_depressor_r": g("mouthLowerDownRight"),
        "upper_lip_raiser_l": g("mouthUpperUpLeft"),
        "upper_lip_raiser_r": g("mouthUpperUpRight"),
        "nose_wrinkler_l": g("noseSneerLeft"),
        "nose_wrinkler_r": g("noseSneerRight"),
        "tongue_out": g("tongueOut"),
    }
    gain = max(0.2, min(4.0, float(expr_gain)))
    vec = np.zeros(len(exp_names), dtype=np.float32)
    for i, name in enumerate(exp_names):
        if name in raw_oxr:
            reg_boost = _SUBTLE_EXPRESSION_BOOST.get(name, 1.0)
            vec[i] = min(2.4, max(0.0, raw_oxr[name] * gain * reg_boost))
    return vec


class GnmLiveEngine:
    """Evaluates GNM v4.0 OPENXR_HEAD in real time and packs ordered CRT 3D points."""

    def __init__(self) -> None:
        self.gnm = gnm_pytorch.GNM.from_remote(
            version=gnm_pytorch.GNMMajorVersion.V4,
            variant=gnm_pytorch.GNMVariant.OPENXR_HEAD,
        ).eval()
        self.exp_names = list(self.gnm.expression_names)
        self.topologies = {
            "clean": build_gnm_scope_topology(self.gnm, "clean"),
            "minimal": build_gnm_scope_topology(self.gnm, "minimal"),
            "full": build_gnm_scope_topology(self.gnm, "full"),
            "dense_mesh": build_gnm_scope_topology(self.gnm, "dense_mesh"),
            "full_cloud": build_gnm_scope_topology(self.gnm, "full_cloud"),
        }
        self._id_zero = torch.zeros(1, self.gnm.identity_dim, dtype=torch.float32)
        self._tr_zero = torch.zeros(1, 3, dtype=torch.float32)
        self._exp_buf = torch.zeros(1, self.gnm.expression_dim, dtype=torch.float32)
        self._rot_buf = torch.zeros(1, self.gnm.num_joints, 3, dtype=torch.float32)
        self.latest_arkit: dict[str, float] = {}
        self.latest_pose: tuple[float, float, float] = (0.0, 0.0, 0.0)  # pitch, yaw, roll rad
        self.expr_gain: float = 1.65
        self.last_input_ts: float = 0.0

    def update_from_payload(self, msg: dict[str, Any]) -> None:
        if "blendshapes" in msg and isinstance(msg["blendshapes"], dict):
            self.latest_arkit = msg["blendshapes"]
        if "exprGain" in msg:
            try:
                self.expr_gain = max(0.2, min(4.0, float(msg["exprGain"])))
            except (TypeError, ValueError):
                pass
        pose = msg.get("pose")
        if isinstance(pose, dict):
            self.latest_pose = (
                float(pose.get("pitch", 0.0)),
                float(pose.get("yaw", 0.0)),
                float(pose.get("roll", 0.0)),
            )
        self.last_input_ts = time.perf_counter()

    def evaluate_binary_frame(self, detail: str = "clean", now_sec: float = 0.0) -> bytes:
        topo = self.topologies.get(detail) or self.topologies["clean"]
        active = (time.perf_counter() - self.last_input_ts) < 2.5 and (
            bool(self.latest_arkit) or any(abs(v) > 1e-4 for v in self.latest_pose)
        )

        if active:
            exp_np = _map_arkit_to_openxr(self.latest_arkit, self.exp_names, self.expr_gain)
            pitch, yaw, roll = self.latest_pose
            # Eye joint rotation driven by gaze blendshapes
            g = lambda k: float(self.latest_arkit.get(k, 0.0))
            eye_l_pitch = (g("eyeLookDownLeft") - g("eyeLookUpLeft")) * 0.35
            eye_l_yaw = (g("eyeLookOutLeft") - g("eyeLookInLeft")) * 0.42
            eye_r_pitch = (g("eyeLookDownRight") - g("eyeLookUpRight")) * 0.35
            eye_r_yaw = (g("eyeLookInRight") - g("eyeLookOutRight")) * 0.42
        else:
            # Smooth alive preview animation while webcam tracking is paused
            exp_np = np.zeros(self.gnm.expression_dim, dtype=np.float32)
            blink_phase = (now_sec * 0.32) % 1.0
            blink = max(0.0, 1.0 - abs(blink_phase - 0.94) / 0.045) if blink_phase > 0.89 else 0.0
            for idx, nm in enumerate(self.exp_names):
                if nm in ("eyes_closed_l", "eyes_closed_r"):
                    exp_np[idx] = blink
                elif nm == "jaw_drop":
                    exp_np[idx] = max(0.0, 0.14 * math.sin(now_sec * 1.4))
                elif nm in ("lip_corner_puller_l", "lip_corner_puller_r"):
                    exp_np[idx] = 0.25 + 0.15 * math.sin(now_sec * 0.9)
            pitch = 0.08 * math.sin(now_sec * 0.8)
            yaw = 0.24 * math.sin(now_sec * 0.55)
            roll = 0.06 * math.cos(now_sec * 0.7)
            eye_l_pitch = eye_r_pitch = 0.0
            eye_l_yaw = eye_r_yaw = 0.18 * math.sin(now_sec * 1.1)

        self._exp_buf[0].copy_(torch.from_numpy(exp_np))
        # Joints: 0=neck, 1=head, 2=left_eye, 3=right_eye (GNM +rot_x pitches chin down)
        self._rot_buf[0, 0, 0] = -pitch * 0.35
        self._rot_buf[0, 0, 1] = yaw * 0.35
        self._rot_buf[0, 0, 2] = -roll * 0.35
        self._rot_buf[0, 1, 0] = -pitch * 0.65
        self._rot_buf[0, 1, 1] = yaw * 0.65
        self._rot_buf[0, 1, 2] = -roll * 0.65
        self._rot_buf[0, 2, 0] = eye_l_pitch
        self._rot_buf[0, 2, 1] = eye_l_yaw
        self._rot_buf[0, 3, 0] = eye_r_pitch
        self._rot_buf[0, 3, 1] = eye_r_yaw

        with torch.no_grad():
            verts = self.gnm(self._id_zero, self._exp_buf, self._rot_buf, self._tr_zero)[0].numpy()

        pts = verts[topo["vert_indices"]].astype(np.float32, copy=False)
        pts[:, 1] -= HEAD_CENTER_Y
        pts[:, 2] -= HEAD_CENTER_Z
        pts *= NORM_SCALE

        header = struct.pack("<4sII", b"GNM3", topo["count"], 1 if active else 0)
        return header + np.ascontiguousarray(pts, dtype="<f4").tobytes()


async def run_server(host: str, port: int) -> None:
    print(f"[GNM Bridge] Initializing Google GNM v4.0 OPENXR_HEAD...", flush=True)
    engine = GnmLiveEngine()
    print(
        f"[GNM Bridge] Ready on ws://{host}:{port} | Points: minimal={engine.topologies['minimal']['count']}, "
        f"clean={engine.topologies['clean']['count']}, full={engine.topologies['full']['count']}, "
        f"dense_mesh={engine.topologies['dense_mesh']['count']}, full_cloud={engine.topologies['full_cloud']['count']}",
        flush=True,
    )

    clients: dict[Any, str] = {}

    async def handler(ws):
        detail = "clean"
        clients[ws] = detail
        try:
            topo = engine.topologies[detail]
            await ws.send(
                json.dumps(
                    {
                        "type": "topology",
                        "detail": detail,
                        "count": topo["count"],
                        "jumps": topo["jumps"].tolist(),
                    }
                )
            )
            async for raw in ws:
                if isinstance(raw, str):
                    msg = json.loads(raw)
                    mtype = msg.get("type")
                    if mtype == "set_detail":
                        req_detail = msg.get("detail", "clean")
                        if req_detail in engine.topologies:
                            detail = req_detail
                            clients[ws] = detail
                            t_next = engine.topologies[detail]
                            await ws.send(
                                json.dumps(
                                    {
                                        "type": "topology",
                                        "detail": detail,
                                        "count": t_next["count"],
                                        "jumps": t_next["jumps"].tolist(),
                                    }
                                )
                            )
                    elif mtype == "pose":
                        engine.update_from_payload(msg)
        except websockets.ConnectionClosed:
            pass
        finally:
            clients.pop(ws, None)

    async def broadcast_loop():
        frame_interval = 1.0 / 60.0
        while True:
            t0 = time.perf_counter()
            if clients:
                # Cache per active detail mode so multiple tabs share compute
                cache: dict[str, bytes] = {}
                dead = []
                for ws, d in list(clients.items()):
                    try:
                        pkt = cache.get(d)
                        if pkt is None:
                            pkt = engine.evaluate_binary_frame(d, t0)
                            cache[d] = pkt
                        await ws.send(pkt)
                    except Exception:
                        dead.append(ws)
                for ws in dead:
                    clients.pop(ws, None)
            elapsed = time.perf_counter() - t0
            await asyncio.sleep(max(0.002, frame_interval - elapsed))

    async with websockets.serve(handler, host, port, max_size=2 * 1024 * 1024):
        await broadcast_loop()


def main() -> None:
    parser = argparse.ArgumentParser(description="CRT-XY Google GNM v4.0 Real-Time 3D Face Bridge")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=4176)
    args = parser.parse_args()
    asyncio.run(run_server(args.host, args.port))


if __name__ == "__main__":
    main()
