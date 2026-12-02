// Screen-reader announcements during a run (v1.70.2, DEC-073). One polite live region (#sr-alerts in index.html) hears
// the keep's health at 75, 50 and 25 percent and a boss's arrival. At most one announcement every ANNOUNCE.gap seconds:
// anything said sooner waits, and only the newest waiting line is kept (a boss outranks a health step), so a busy wave
// never floods the reader. Pure apart from the element it writes to; the clock and the timer are injectable for tests.
import { t } from './i18n.js';

export const ANNOUNCE = { gap: 3, castleSteps: [75, 50, 25] };

// The lowest health step crossed on the way down from `prev` to `now` (fractions 0..1), or null. Healing back above a
// step and falling again announces it again.
export function castleStep(prev, now, steps = ANNOUNCE.castleSteps) {
  if (!(now < prev)) return null;
  let hit = null;
  for (const s of steps) if (prev * 100 > s && now * 100 <= s) hit = s;
  return hit;
}

export class Announcer {
  constructor(el, { now = () => performance.now() / 1000, schedule = (fn, ms) => setTimeout(fn, ms), cancel = (h) => clearTimeout(h) } = {}) {
    this.el = el; this.now = now; this.schedule = schedule; this.cancel = cancel;
    this.last = -Infinity; this.pending = null; this.timer = null; this.said = [];
  }
  // prio: 2 = boss, 1 = keep health. Returns true if it was spoken now.
  say(text, prio = 1) {
    const now = this.now();
    if (now - this.last >= ANNOUNCE.gap && !this.pending) { this.speak(text, now); return true; }
    if (!this.pending || prio >= this.pending.prio) this.pending = { text, prio };
    if (!this.timer) this.timer = this.schedule(() => this.flush(), Math.max(0, (this.last + ANNOUNCE.gap - now) * 1000));
    return false;
  }
  flush() {
    this.timer = null;
    if (!this.pending) return;
    const now = this.now();
    if (now - this.last < ANNOUNCE.gap) { this.timer = this.schedule(() => this.flush(), (this.last + ANNOUNCE.gap - now) * 1000); return; }
    const p = this.pending; this.pending = null;
    this.speak(p.text, now);
  }
  speak(text, now) {
    this.last = now; this.said.push(text);
    if (this.said.length > 20) this.said.shift();
    if (!this.el) return;
    this.el.textContent = '';   // clear first, so the same words twice are still read
    this.el.textContent = text;
  }
  stop() { if (this.timer) this.cancel(this.timer); this.timer = null; this.pending = null; if (this.el) this.el.textContent = ''; }
}

export const castleLine = (pct) => t('sr.castle', { n: pct });
export const bossLine = (name) => t('sr.boss', { name });
