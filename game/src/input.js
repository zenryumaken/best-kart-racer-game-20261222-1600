// input.js — keyboard (arrows/WASD, Shift drift, Space item, Enter confirm,
// M mute, P pause) and touch (left/right halves steer, centre tap fires the
// item, throttle is automatic while touching). Exposes a per-frame input
// snapshot for the simulation plus edge-triggered menu events.

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.itemQueued = false;
    this.events = []; // 'confirm' | 'up' | 'down' | 'left' | 'right' | 'mute' | 'pause' | 'back'
    this.touchSteer = 0;
    this.touching = false;

    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(k);
      if (k === ' ' || k === 'enter') { if (k === ' ') this.itemQueued = true; }
      if (k === 'enter') this.events.push('confirm');
      if (k === 'arrowup' || k === 'w') this.events.push('up');
      if (k === 'arrowdown' || k === 's') this.events.push('down');
      if (k === 'arrowleft' || k === 'a') this.events.push('left');
      if (k === 'arrowright' || k === 'd') this.events.push('right');
      if (k === 'm') this.events.push('mute');
      if (k === 'p' || k === 'escape') this.events.push('pause');
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());

    const setTouch = (e) => {
      const rect = canvas.getBoundingClientRect();
      const touches = [...e.touches];
      this.touching = touches.length > 0;
      this.touchSteer = 0;
      for (const t of touches) {
        const fx = (t.clientX - rect.left) / rect.width;
        if (fx < 0.38) this.touchSteer -= 1;
        else if (fx > 0.62) this.touchSteer += 1;
      }
    };
    canvas.addEventListener('touchstart', (e) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      for (const t of e.changedTouches) {
        const fx = (t.clientX - rect.left) / rect.width;
        const fy = (t.clientY - rect.top) / rect.height;
        if (fx >= 0.38 && fx <= 0.62 && fy > 0.4) this.itemQueued = true;
        if (fy < 0.35) this.events.push('confirm');
      }
      setTouch(e);
    }, { passive: false });
    canvas.addEventListener('touchmove', (e) => { e.preventDefault(); setTouch(e); }, { passive: false });
    canvas.addEventListener('touchend', (e) => { e.preventDefault(); setTouch(e); }, { passive: false });
    canvas.addEventListener('touchcancel', () => { this.touching = false; this.touchSteer = 0; });
  }

  // Snapshot for one simulation step. itemPressed is edge-triggered.
  snapshot() {
    const k = this.keys;
    const steer = (k.has('arrowright') || k.has('d') ? 1 : 0)
      - (k.has('arrowleft') || k.has('a') ? 1 : 0) + this.touchSteer;
    const snap = {
      steer: Math.max(-1, Math.min(1, steer)),
      accel: k.has('arrowup') || k.has('w') || this.touching,
      brake: k.has('arrowdown') || k.has('s'),
      drift: k.has('shift'),
      itemPressed: this.itemQueued,
    };
    this.itemQueued = false;
    return snap;
  }

  drainEvents() {
    const out = this.events;
    this.events = [];
    return out;
  }
}
