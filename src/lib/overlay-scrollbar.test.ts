import test from 'node:test';
import assert from 'node:assert/strict';
import { getThumbGeometry, scrollFromThumbTravel } from './overlay-scrollbar';

test('no floating thumb is painted when content fits', () => {
  assert.equal(getThumbGeometry({ viewport: 600, content: 600, offset: 0 }), null);
});

test('thumb size tracks the visible fraction and clamps to a usable minimum', () => {
  const half = getThumbGeometry({ viewport: 600, content: 1200, offset: 0 });
  assert.equal(half?.length, 300);
  assert.equal(half?.maxTravel, 300);

  const huge = getThumbGeometry({ viewport: 600, content: 100000, offset: 0 });
  assert.equal(huge?.length, 28);
  assert.equal(huge?.maxTravel, 572);
});

test('thumb offset follows scroll position and clamps out-of-range values', () => {
  const middle = getThumbGeometry({ viewport: 600, content: 1200, offset: 300 });
  assert.equal(middle?.offset, 150);
  assert.equal(getThumbGeometry({ viewport: 600, content: 1200, offset: -50 })?.offset, 0);
  assert.equal(getThumbGeometry({ viewport: 600, content: 1200, offset: 99999 })?.offset, 300);
});

test('dragging a thumb maps its travel back to the full scroll range', () => {
  const geometry = getThumbGeometry({ viewport: 600, content: 1200, offset: 0 });
  assert.ok(geometry);
  const metrics = { viewport: 600, content: 1200 };
  assert.equal(scrollFromThumbTravel({ ...metrics, maxTravel: geometry.maxTravel }, 150), 300);
  assert.equal(scrollFromThumbTravel({ ...metrics, maxTravel: geometry.maxTravel }, -20), 0);
  assert.equal(scrollFromThumbTravel({ ...metrics, maxTravel: geometry.maxTravel }, 9999), 600);
});
