// Springs and gesture maths. Motion always starts from the value on screen,
// carries the finger's velocity, and can be re-targeted at any moment.

export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * A spring you can drive: set(value) jumps (while dragging), to(target, velocity)
 * animates from wherever it is now. damping 1 = no bounce; response = seconds.
 */
export function spring(onUpdate, { value = 0, damping = 1, response = 0.35 } = {}) {
  let x = value, v = 0, target = value, raf = 0, last = 0, done = null;
  let k = 0, c = 0;
  const tune = (d, r) => { k = (2 * Math.PI / r) ** 2; c = (4 * Math.PI * d) / r; };
  tune(damping, response);
  const stop = () => { cancelAnimationFrame(raf); raf = 0; };
  const finish = () => { stop(); x = target; v = 0; onUpdate(x); const d = done; done = null; d?.(); };
  const frame = (now) => {
    let dt = Math.min((now - last) / 1000, 0.064); last = now;
    while (dt > 0) { // small fixed steps keep the spring stable at any frame rate
      const h = Math.min(dt, 0.004);
      v += (-k * (x - target) - c * v) * h; x += v * h; dt -= h;
    }
    if (Math.abs(x - target) < 0.4 && Math.abs(v) < 8) return finish();
    onUpdate(x);
    raf = requestAnimationFrame(frame);
  };
  return {
    get value() { return x; },
    get moving() { return !!raf; },
    set(nx) { stop(); done = null; x = target = nx; v = 0; onUpdate(x); },
    to(nt, { velocity = 0, damping: d = damping, response: r = response } = {}) {
      return new Promise((resolve) => {
        done?.(); done = resolve; target = nt; tune(d, r);
        if (reducedMotion()) return finish();
        v = raf ? v + velocity : velocity;
        if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
      });
    },
    stop,
  };
}

/** Where a flick would come to rest (same curve as scroll deceleration). */
export const project = (velocity, rate = 0.998) => (velocity / 1000) * rate / (1 - rate);

/** Past an edge the element follows less and less. */
export const rubberband = (over, dimension, constant = 0.55) =>
  (over * dimension * constant) / (dimension + constant * Math.abs(over));

/** Tracks recent pointer positions so the release velocity (px/s) is known. */
export function velocityTracker() {
  let pts = [];
  return {
    add(x, y, t) { pts.push([x, y, t]); if (pts.length > 6) pts.shift(); },
    reset() { pts = []; },
    get() {
      const b = pts.at(-1); if (!b) return { x: 0, y: 0 };
      const a = pts.find((p) => b[2] - p[2] <= 100) || pts[0];
      const dt = b[2] - a[2];
      return dt > 0 ? { x: ((b[0] - a[0]) / dt) * 1000, y: ((b[1] - a[1]) / dt) * 1000 } : { x: 0, y: 0 };
    },
  };
}
