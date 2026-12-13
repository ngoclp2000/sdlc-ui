import assert from 'node:assert/strict';
import test from 'node:test';
import { placement, readProgress, tours } from './tour-model.js';

test('each topic has a stable link and readable steps with a target', () => {
  assert.equal(new Set(tours.map(({ id }) => id)).size, tours.length);
  for (const { id, name, steps } of tours) {
    assert.match(id, /^[a-z-]+$/);
    assert.ok(name && steps.length && id !== 'menu');
    for (const { scene, target, title, text } of steps) assert.ok(scene && target && title && text);
  }
});

test('tour progress only restores known topics and valid steps', () => {
  for (const value of ['malformed', '', 'null', '{"completed":"office"}', '{"resume":{"id":"removed","index":0}}']) {
    assert.deepEqual(readProgress(value), { completed: [], resume: null });
  }
  const resume = { id: 'office', index: 2 };
  const saved = JSON.stringify({ completed: ['office', 'missing', 'office'], resume: { ...resume, extra: 'discard' } });
  assert.deepEqual(readProgress(saved), { completed: ['office'], resume });
  for (const index of [-1, 1.3, '2', null, tours[0].steps.length]) {
    assert.equal(readProgress(JSON.stringify({ resume: { id: tours[0].id, index } })).resume, null);
  }
});

test('a tour card fits small and wide screens without covering the spotlight', () => {
  for (const [width, height] of [[320, 568], [390, 844], [1366, 768]]) {
    const card = { width: Math.min(380, width - 28), height: 260 };
    for (const rect of [
      { top: 6, left: 5, right: width - 20, bottom: 72 },
      { top: height - 82, bottom: height, left: width - 88, right: width },
      { top: -120, bottom: height + 30, left: 0, right: width },
      { top: height / 2 - 100, bottom: height / 2 + 100, left: 14, right: 175 },
    ]) {
      const { spot, card: { top, left } } = placement(rect, card, width, height);
      assert.ok(left >= 0 && left + card.width <= width);
      assert.ok(top >= 0 && top + card.height <= height);
      assert.ok(spot.width > 0 && spot.height > 0);
      assert.ok(spot.top + spot.height <= top || top + card.height <= spot.top ||
        spot.left + spot.width <= left || left + card.width <= spot.left);
    }
  }
});
