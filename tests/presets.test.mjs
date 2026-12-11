import test from 'node:test';
import assert from 'node:assert/strict';
import { FACTORY_PRESETS, ScopePresetStore, FaceRigStore } from '../public/presets.js';

function createMockStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v))
  };
}

test('ScopePresetStore manages factory presets, custom patches, hotkeys, and JSON export/import', () => {
  assert.ok(FACTORY_PRESETS.length >= 7);
  const store = new ScopePresetStore(createMockStorage());

  // Factory presets should not claim numeric hotkeys so User Patches never clash
  assert.equal(store.getByHotkey('1'), null);

  const saved = store.saveUserPreset('Acid Shred', { renderMode: 'points', monochrome: true, speakerVolume: 0.25, speakerMuted: true, scopePaused: true }, '9');
  assert.ok(saved.id.startsWith('user-'));
  assert.equal('speakerVolume' in saved.settings, false);
  assert.equal('speakerMuted' in saved.settings, false);
  assert.equal('scopePaused' in saved.settings, false);
  assert.equal(store.getByHotkey('9').name, 'Acid Shred');

  store.assignHotkey(saved.id, '0');
  assert.equal(store.getByHotkey('9'), null);
  assert.equal(store.getByHotkey('0').name, 'Acid Shred');

  const json = store.exportJson();
  const store2 = new ScopePresetStore(createMockStorage());
  const imported = store2.importJson(json);
  assert.equal(imported, 1);
  assert.equal(store2.getByHotkey('0').name, 'Acid Shred');

  const reloaded = new ScopePresetStore(store.storage);
  assert.ok(reloaded.getAll().some((p) => p.name === 'Acid Shred'));

  reloaded.setDefaultPresetId(saved.id);
  assert.equal(reloaded.getDefaultPresetId(), saved.id);
  assert.equal(reloaded.resolveDefaultPreset()?.name, 'Acid Shred');

  const renamed = reloaded.renameUserPreset(saved.id, 'Acid Shred v2');
  assert.equal(renamed?.name, 'Acid Shred v2');
  assert.equal(reloaded.getById(saved.id)?.name, 'Acid Shred v2');

  assert.equal(reloaded.deleteUserPreset(saved.id), true);
  assert.equal(reloaded.getDefaultPresetId(), '');
  assert.equal(reloaded.getByHotkey('0'), null);
});

test('FaceRigStore saves, renames, reloads, and deletes motion link presets', () => {
  const storage = createMockStorage();
  const rigs = new FaceRigStore(storage);
  const rig = rigs.saveRig('Head Shred Rig', {
    audioWarp: { channelId: 'headYaw', amount: 0.5, sensitivity: 1.25, smooth: 0.25, enabled: true },
    fmShred: { channelId: 'mouthOpen', amount: 0.85, sensitivity: 1.0, smooth: 0.15, enabled: true }
  });
  assert.ok(rig.id.startsWith('rig-'));
  assert.equal(rigs.rigs.length, 1);

  const renamed = rigs.renameRig(rig.id, 'Eyebrow Shred v2');
  assert.equal(renamed?.name, 'Eyebrow Shred v2');

  const reloaded = new FaceRigStore(storage);
  assert.equal(reloaded.rigs.length, 1);
  assert.equal(reloaded.rigs[0].name, 'Eyebrow Shred v2');
  assert.equal(reloaded.rigs[0].modLinks.audioWarp.channelId, 'headYaw');

  assert.equal(reloaded.deleteRig(rig.id), true);
  assert.equal(reloaded.rigs.length, 0);
});
