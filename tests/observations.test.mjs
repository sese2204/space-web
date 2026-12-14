import test from 'node:test';
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { BODIES } from '../src/bodies.js';
import { observations } from '../src/observations.js';

function asset(path) {
  assert.ok(statSync(new URL('../media/' + path, import.meta.url)).size > 0, path);
}

test('every station and surface marker opens a local, credited record', () => {
  assert.deepEqual(Object.keys(observations).sort(), BODIES.map(b => b.id).sort());
  for (const { id, pois = [], render } of BODIES) {
    const entries = observations[id];
    assert.ok(entries.length, id);
    assert.deepEqual(entries.filter(r => r.poi).map(r => r.poi).sort(), pois.map(p => p.id).sort(), id);
    if (render.base === 'LRO') Object.values(render.tex).forEach(file => asset('maps/' + file));
    for (const entry of entries) {
      assert.ok(['photo', 'video', 'panorama'].includes(entry.kind));
      assert.ok(entry.title && entry.mission && entry.description);
      if (entry.followUp) assert.ok(entries.some(r => r.id === entry.followUp));
      asset('thumb/' + entry.id + '.webp');
      for (const media of [entry, entry.audio].filter(Boolean)) {
        assert.ok(media.credit);
        assert.match(media.source, /^https:\/\//);
        asset(media.file);
      }
    }
  }
});
