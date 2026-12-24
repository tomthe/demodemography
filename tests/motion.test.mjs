// Numbers that glide to new targets (js/kit/scene.js): who wins when a step asks twice, and when a reader hurries on.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Values, clock } from '../js/kit/scene.js';

const at = (v, ms) => { clock.now = ms; v._update(ms); };

test('a film asked for at the beginning of a step is not cut short by the "everything else to its place" at the end of the same step', () => {
  clock.now = 1000; const v = new Values({ year: 1950, k: 0 });
  v.to({ year: 2023 }, { delay: 500, dur: 14500, ease: 'linear' }).to({ year: 2023, k: 1 }, { dur: 700 });
  at(v, 1400); assert.equal(v.year, 1950);
  at(v, 1000 + 500 + 7250); assert.ok(Math.abs(v.year - 1986.5) < 0.01, `half way: ${v.year}`); assert.equal(v.k, 1);
  at(v, 16001); assert.equal(v.year, 2023);
});

test('what still waits since an earlier step starts sooner when the next step asks for the same', () => {
  clock.now = 0; const v = new Values({ a: 0 });
  v.to({ a: 1 }, { delay: 5000, dur: 1000 }); at(v, 400);
  v.to({ a: 1 }, { dur: 700 }); at(v, 1100); assert.equal(v.a, 1);
});

test('in that next step, too, the first word counts', () => {
  clock.now = 0; const v = new Values({ a: 0 });
  v.to({ a: 1 }, { delay: 9000, dur: 1000 }); at(v, 400);
  v.to({ a: 1 }, { delay: 500, dur: 4000, ease: 'linear' }).to({ a: 1 }, { dur: 700 });
  at(v, 2900); assert.ok(Math.abs(v.a - 0.5) < 0.01, `half way: ${v.a}`);
});

test('what is on its way already is not started again, and a new target starts from where the number stands', () => {
  clock.now = 0; const v = new Values({ a: 0 });
  v.to({ a: 1 }, { dur: 1000, ease: 'linear' }); at(v, 500); v.to({ a: 1 }, { dur: 1000 }); at(v, 1000); assert.equal(v.a, 1);
  v.to({ a: 0 }, { dur: 1000, ease: 'linear' }); at(v, 1250); v.to({ a: 1 }, { dur: 1000, ease: 'linear' }); at(v, 1250); assert.ok(Math.abs(v.a - 0.75) < 1e-9);
});
