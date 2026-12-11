# CRT-XY // Sound & Image Oscilloscope Art Studio

Desktop VJ & Browser WebGL2 Phosphor Oscilloscope Studio with Dual Wave/Wavefold Synth, 3-Band Stereo EQ, 3D `.OBJ` Vectorizer, 66-Channel MediaPipe Face/Body Modulation, Multi-Monitor Projector Output, and Hardware MIDI Learn.

## Quick Start (Desktop App — Fastest for Live VJ & `git pull` Updates)

```bash
npm install
npm run desktop
```

After pulling updates from your online repo:
```bash
git pull
```
Click **Reload App** in the **Presets → VJ Deck, MIDI & Desktop Updates** card (or press `Ctrl+R`) to refresh instantly without waiting for a compile.

## Browser Web Mode
```bash
npm start
# Open http://localhost:4174
```

## Live VJ Multi-Window & Hardware Features
- **Projector Out:** Opens `/projector.html` cleanly on a secondary HDMI/LED monitor (with `F` fullscreen, `B` blackout stage cut, `G` graticule overlay, `M` move monitor).
- **Pop Out Cam Alone / Pop Out Sliders:** Independent resizable desktop windows for webcam tracking and 66 live sliders.
- **MIDI Learn:** Click **MIDI Learn**, select any parameter slider, and turn a knob/fader on your MIDI controller to bind it cleanly.

## Publishing Auto-Updating Windows `.exe` Releases via GitHub
1. Set your `"repository"` URL in `package.json`.
2. Push a version tag (`git tag v1.0.1 && git push --tags`).
3. GitHub Actions builds `CRT-XY Oscilloscope Studio` Windows installer + `latest.yml` for `electron-updater` auto-updates.
