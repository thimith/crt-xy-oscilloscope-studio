import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMidiMessage, MidiController } from '../public/midiController.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v))
  };
}

test('parseMidiMessage decodes CC and Note-On packets cleanly', () => {
  const cc = parseMidiMessage(new Uint8Array([0xb2, 21, 127]));
  assert.equal(cc.type, 'cc');
  assert.equal(cc.channel, 3);
  assert.equal(cc.controller, 21);
  assert.equal(cc.key, 'ch3:cc21');
  assert.equal(cc.normValue, 1);

  const note = parseMidiMessage(new Uint8Array([0x90, 60, 64]));
  assert.equal(note.type, 'note');
  assert.equal(note.key, 'ch1:note60');
  assert.ok(note.normValue > 0.49 && note.normValue < 0.51);
});

test('MidiController supports MIDI Learn binding, persistence, and live CC updates', () => {
  const storage = createMemoryStorage();
  const ctrl = new MidiController(storage);
  const events = [];
  ctrl.onParamChange = (paramKey, normValue) => events.push({ paramKey, normValue });

  ctrl.setLearning(true);
  ctrl.selectPendingParam('wavefold', 'Wavefold Distortion');
  ctrl.handleMidiBytes(new Uint8Array([0xb0, 74, 64]));

  assert.equal(events.length, 1);
  assert.equal(events[0].paramKey, 'wavefold');
  assert.ok(events[0].normValue > 0.49 && events[0].normValue < 0.51);

  const reloaded = new MidiController(storage);
  assert.equal(reloaded.getBindingForParam('wavefold')?.midiKey, 'ch1:cc74');
});
