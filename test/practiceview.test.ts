import test from 'node:test';
import assert from 'node:assert/strict';
import { accuracy, edge, practiceHash } from '../src/view/practice.ts';

test('the address says which practice', () => {
  assert.equal(practiceHash('#practice=range'), 'range');
  assert.equal(practiceHash('#practice=tutorial'), 'tutorial');
  assert.equal(practiceHash('#practice='), 'tutorial');
  assert.equal(practiceHash('#seed=4'), null);
  assert.equal(practiceHash('#join=abc'), null);
});

test('accuracy', () => { assert.equal(accuracy(0, 0), 0); assert.equal(accuracy(1, 3), 33); assert.equal(accuracy(5, 4), 100); });

test('the marker stays on the screen', () => {
  const pad = { top: 74, bottom: 180, side: 44 };
  assert.deepEqual(edge(0, 0, false, 1280, 720, pad), { x: 640, y: 360, off: false, angle: 0 });
  assert.deepEqual(edge(3, 0, false, 1280, 720, pad), { x: 1236, y: 360, off: true, angle: 0 });
  assert.equal(edge(0, 4, false, 1280, 720, pad).y, 74);
  assert.equal(edge(0, -4, false, 1280, 720, pad).y, 540);
  assert.equal(edge(0.5, 0, true, 1280, 720, pad).x, 44); // behind and to the right on paper is to the left
  assert.deepEqual(edge(0, 0, true, 1280, 720, pad), { x: 640, y: 540, off: true, angle: 90 });
});
