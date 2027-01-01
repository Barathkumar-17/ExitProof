// The moving picture on one canvas: strings, scissors and a magnifier. It stops when nothing moves.
// It only draws what it is given. What each string means is decided in src/web/scene.ts.
export type Line = {
  id: string; order: number; side: "l" | "r"; slot: number; total: number;
  /** Who holds the near end. */
  from: "leaver" | "successor";
  colour: string;
  /** Frames to wait before it appears. */
  delay: number;
  dashed: boolean; thick: boolean; cut: boolean;
  /** What is being done to it right now. */
  tool: "scissors" | "lens" | null;
  /** Being read again. The magnifier visits these. */
  reading: boolean;
  moving: boolean;
  /** Pulled tight while the approve button is held. */
  tense: boolean;
  focus: -1 | 0 | 1;
};
type Point = { x: number; y: number };
type Box = Point & { w: number; h: number };
type Curve = [number, number][];
type Strand = {
  line: Line; near: Point; far: Point; nearV: Point; farV: Point; nearTo: Point; farTo: Point;
  /** One spring moves the whole curve sideways. */
  bend: number; bendV: number;
  /** 0 is whole, 1 is gone. */
  cut: number; wait: number; fresh: boolean; placed: boolean; anchor: string;
};
type Tool = Point & { vx: number; vy: number; angle: number; open: number; show: number; lens: boolean };

/** Sounds that belong to something the picture just did. */
export type Voice = { touch(order: number, force: number): void; snip(order: number): void };

const INK = "#2B1730";
const WIDE = 860;
const ease = (t: number) => 1 - (1 - Math.max(0, Math.min(1, t))) ** 3;
const at = (curve: Curve, i: number) => curve[Math.max(0, Math.min(curve.length - 1, i))]!;

export class Strings {
  /** Sends the magnifier around while access is being read. */
  roaming = false;
  /** True while the approve button is held. */
  held = false;
  private readonly pen: CanvasRenderingContext2D | null;
  private readonly still: MediaQueryList;
  private readonly resize: ResizeObserver;
  private readonly onScreen: IntersectionObserver;
  private strands = new Map<string, Strand>();
  private box: Record<string, Box> = {};
  private sockets = new Map<string, Point>();
  private width = 0; private height = 0; private ratio = 1; private small = false;
  private origin = { left: 0, top: 0 };
  private frameId = 0; private quiet = 0; private last = 0; private now = 0; private skip = 0;
  private visible = true; private dead = false; private first = true;
  private pull = 0; private snip = 0; private visit = 0;
  private pointer: Point | null = null;
  private tool: Tool = { x: 0, y: 0, vx: 0, vy: 0, angle: 0, open: 1, show: 0, lens: false };

  constructor(private readonly canvas: HTMLCanvasElement, private readonly root: HTMLElement, private readonly eyes: () => SVGGElement | null, private readonly voice: Voice) {
    this.pen = canvas.getContext("2d");
    this.still = window.matchMedia("(prefers-reduced-motion: reduce)");
    root.addEventListener("pointermove", this.onPointer);
    root.addEventListener("focusin", this.onFocus);
    this.resize = new ResizeObserver(() => this.refit());
    this.resize.observe(root);
    this.onScreen = new IntersectionObserver((seen) => { this.visible = seen.at(-1)?.isIntersecting ?? true; if (this.visible) this.wake(); });
    this.onScreen.observe(canvas);
    void document.fonts?.ready.then(() => this.refit());
    this.size();
  }

  stop(): void {
    this.dead = true;
    cancelAnimationFrame(this.frameId);
    this.root.removeEventListener("pointermove", this.onPointer);
    this.root.removeEventListener("focusin", this.onFocus);
    this.resize.disconnect();
    this.onScreen.disconnect();
  }

  show(lines: Line[]): void {
    const first = this.first;
    this.first = false;
    const ids = new Set(lines.map((l) => l.id));
    for (const id of this.strands.keys()) if (!ids.has(id)) this.strands.delete(id);
    let cuts = 0;
    const next = new Map<string, Strand>();
    for (const line of lines) {
      const zero = () => ({ x: 0, y: 0 });
      const strand = this.strands.get(line.id) ?? {
        line, near: zero(), far: zero(), nearV: zero(), farV: zero(), nearTo: zero(), farTo: zero(),
        bend: 0, bendV: 0, cut: line.cut ? 1 : 0, wait: first ? 0 : line.delay, fresh: !first, placed: false, anchor: "",
      };
      const was = strand.line;
      strand.line = line;
      if (line.cut && !was.cut) { strand.cut = 0.001; cuts++; }
      if (!line.cut) strand.cut = 0;
      next.set(line.id, strand);
    }
    this.strands = next;
    // One cut is shown happening. Many at once is a jump in the replay, so they are simply gone.
    if (cuts > 1) for (const s of next.values()) if (s.cut) s.cut = 1;
    if (cuts === 1) {
      this.snip = 1;
      const gone = [...next.values()].find((s) => s.cut && s.cut < 1);
      if (gone) this.voice.snip(gone.line.order);
      for (const s of next.values()) if (!s.cut) s.bendV += Math.random() < 0.5 ? -3.2 : 3.2;
    }
    this.measure();
    if (first || this.still.matches) this.settle(); else this.wake();
  }

  /** Call when the layout may have moved without the lines changing. */
  relayout(): void { if (!this.dead && !this.first) { this.measure(); if (this.still.matches) this.settle(); else this.wake(); } }
  pluck(force: number): void { let n = 0; for (const s of this.strands.values()) s.bendV += n++ % 2 ? force : -force; this.wake(); }
  wake(): void {
    if (this.dead || this.still.matches) return;
    this.quiet = 0;
    if (!this.frameId) { this.last = 0; this.frameId = requestAnimationFrame(this.frame); }
  }

  private refit(): void { if (!this.dead) { this.size(); this.measure(); this.settle(); } }
  private settle(): void {
    for (const s of this.strands.values()) {
      s.near = { ...s.nearTo }; s.far = { ...s.farTo }; s.nearV = { x: 0, y: 0 }; s.farV = { x: 0, y: 0 };
      s.bend = s.bendV = 0; s.wait = 0; s.fresh = false; if (s.cut) s.cut = 1;
    }
    this.draw();
    this.wake();
  }
  private size(): void {
    this.width = this.root.offsetWidth; this.height = this.root.offsetHeight;
    this.ratio = Math.min(2, window.devicePixelRatio || 1); this.small = this.width <= WIDE;
    const w = Math.round(this.width * this.ratio), h = Math.round(this.height * this.ratio);
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
  }
  private measure(): void {
    const root = this.root.getBoundingClientRect();
    this.origin = { left: root.left, top: root.top };
    const read = (el: Element): Box => { const b = el.getBoundingClientRect(); return { x: b.left - root.left, y: b.top - root.top, w: b.width, h: b.height }; };
    this.box = {};
    for (const el of this.root.querySelectorAll<HTMLElement>("[data-plug]")) this.box[el.dataset.plug!] = read(el);
    this.sockets.clear();
    for (const el of this.root.querySelectorAll<HTMLElement>("[data-socket]")) { const b = read(el); this.sockets.set(el.dataset.socket!, { x: b.x + b.w / 2, y: b.y + b.h / 2 }); }
    for (const s of this.strands.values()) this.aim(s);
  }
  /** Where both ends belong. If only the page moved, the string moves with it at once. */
  private aim(s: Strand): void {
    const door = this.box.door, next = this.box.next, { line } = s;
    if (!door) return;
    const way = line.side === "l" ? -1 : 1, oldNear = s.nearTo, oldFar = s.farTo;
    s.nearTo = line.from === "successor" && next
      ? { x: next.x + next.w / 2 + (this.small ? -1 : way) * next.w * 0.22, y: next.y + next.h * 0.84 }
      : { x: door.x + door.w / 2 + (this.small ? -1 : way) * door.w * 0.12, y: door.y + door.h * (this.small ? 0.62 + line.order * Math.min(0.036, 0.24 / line.total) : 0.665 + line.slot * 0.05) };
    s.farTo = this.sockets.get(line.id) ?? s.nearTo;
    const anchor = `${line.from}${this.small}`;
    if (!s.placed) { s.near = { ...s.nearTo }; s.far = s.fresh ? { ...s.nearTo } : { ...s.farTo }; s.placed = true; }
    else if (s.anchor === anchor) {
      s.near.x += s.nearTo.x - oldNear.x; s.near.y += s.nearTo.y - oldNear.y;
      s.far.x += s.farTo.x - oldFar.x; s.far.y += s.farTo.y - oldFar.y;
    } else s.bendV += line.side === "l" ? 5 : -5;
    s.anchor = anchor;
  }

  private curve(s: Strand): Curve {
    return this.small ? this.gutter(s) : this.arc(s);
  }
  private arc({ near: a, far: b, line, bend }: Strand): Curve {
    const points: Curve = [], m = (b.x - a.x) * 0.5, dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy) || 1;
    const tight = line.tense ? ease(this.pull) * 0.82 : 0;
    for (let i = 0; i <= 26; i++) {
      const u = i / 26, v = 1 - u, p = v ** 3, q = 3 * v * v * u, r = 3 * v * u * u, t = u ** 3, side = bend * Math.sin(Math.PI * u);
      const x = p * a.x + q * (a.x + m) + r * (b.x - m) + t * b.x, y = (p + q) * a.y + (r + t) * b.y;
      points.push([x + (a.x + dx * u - x) * tight - (dy / length) * side, y + (a.y + dy * u - y) * tight + (dx / length) * side]);
    }
    return points;
  }
  /** On a phone the strings run down the left edge, one lane each. */
  private gutter({ near: a, far: b, line, bend }: Strand): Curve {
    const lane = b.x - (line.from === "successor" ? 49 : 33 + line.order * Math.min(6.6, 44 / line.total)), r = 12;
    const path: Curve = [[a.x, a.y], [lane + r, a.y]];
    for (let i = 1; i <= 6; i++) { const t = (i / 12) * Math.PI; path.push([lane + r - r * Math.sin(t), a.y + r - r * Math.cos(t)]); }
    path.push([lane, b.y - r]);
    for (let i = 1; i <= 6; i++) { const t = (i / 12) * Math.PI; path.push([lane + r - r * Math.cos(t), b.y - r + r * Math.sin(t)]); }
    path.push([b.x, b.y]);
    const lengths = [0];
    for (let i = 1; i < path.length; i++) lengths.push(lengths[i - 1]! + Math.hypot(path[i]![0] - path[i - 1]![0], path[i]![1] - path[i - 1]![1]));
    const points: Curve = [], total = lengths.at(-1)!;
    for (let i = 0, j = 1; i <= 60; i++) {
      const want = (i / 60) * total;
      while (j < lengths.length - 1 && lengths[j]! < want) j++;
      const f = (want - lengths[j - 1]!) / (lengths[j]! - lengths[j - 1]! || 1), p = path[j - 1]!, q = path[j]!;
      points.push([p[0] + (q[0] - p[0]) * f + (i && i < 60 ? bend * 0.3 * Math.sin((i / 60) * Math.PI) : 0), p[1] + (q[1] - p[1]) * f]);
    }
    return points;
  }

  /** The leaver's eyes follow what matters: the pointer, the focused control or the tool. */
  private look(x: number, y: number): void {
    const door = this.box.door, eyes = this.eyes();
    if (!door || !eyes || this.still.matches) return;
    const dx = x - door.x - door.w / 2, dy = y - door.y - door.h * 0.45, far = Math.hypot(dx, dy) || 1, k = Math.min(1, far / 160);
    eyes.style.transform = `translate(${(dx / far) * 5 * k}px, ${(dy / far) * 4 * k}px)`;
  }
  private onFocus = (event: FocusEvent): void => {
    if (!(event.target instanceof Element)) return;
    const b = event.target.getBoundingClientRect();
    this.look(b.left + b.width / 2 - this.origin.left, b.top + b.height / 2 - this.origin.top);
  };
  private onPointer = (event: PointerEvent): void => {
    if (this.still.matches) return;
    const root = this.root.getBoundingClientRect(), to = { x: event.clientX - root.left, y: event.clientY - root.top }, from = this.pointer;
    this.pointer = to;
    this.look(to.x, to.y);
    if (!from || event.pointerType === "touch") return;
    let hit = false;
    for (const s of this.strands.values()) {
      if (s.cut || !s.placed) continue;
      const c = this.curve(s);
      for (let i = 1; i < c.length; i++) if (crosses(from, to, c[i - 1]!, c[i]!)) {
        const dx = s.far.x - s.near.x, dy = s.far.y - s.near.y;
        if (Math.abs(s.bend) < 2) this.voice.touch(s.line.order, Math.min(1, Math.hypot(to.x - from.x, to.y - from.y) / 60));
        s.bendV += Math.max(-9, Math.min(9, (((to.x - from.x) * -dy + (to.y - from.y) * dx) / (Math.hypot(dx, dy) || 1)) * 0.7));
        hit = true;
        break;
      }
    }
    if (hit) this.wake();
  };

  /** Moves everything one sixtieth of a second. Returns how much moved. */
  private step(): number {
    const before = this.pull;
    this.pull = this.held ? Math.min(1, before + 0.019) : Math.max(0, before - 0.05);
    let most = this.held || this.pull !== before ? 1 : 0;
    const follow = (p: Point, v: Point, to: Point, stiff: number, drag: number) => {
      v.x = (v.x + (to.x - p.x) * stiff) * drag; v.y = (v.y + (to.y - p.y) * stiff) * drag;
      p.x += v.x; p.y += v.y; most = Math.max(most, Math.abs(v.x) + Math.abs(v.y));
    };
    for (const s of this.strands.values()) {
      if (s.wait > 0) { s.wait--; most = 1; if (s.wait <= 0 && s.fresh && !s.cut) this.voice.touch(s.line.order, 0.4); continue; }
      follow(s.far, s.farV, s.farTo, s.fresh ? 0.075 : 0.03, s.fresh ? 0.72 : 0.8);
      follow(s.near, s.nearV, s.nearTo, 0.03, 0.8);
      if (s.fresh && Math.hypot(s.far.x - s.farTo.x, s.far.y - s.farTo.y) < 2) s.fresh = false;
      if (this.held && this.pull > 0.6 && s.line.tense) s.bendV += (Math.random() - 0.5) * 1.5;
      s.bendV = (s.bendV - s.bend * 0.16) * 0.935; s.bend += s.bendV;
      most = Math.max(most, Math.abs(s.bendV) + Math.abs(s.bend) * 0.2);
      if (s.cut && s.cut < 1) { s.cut = Math.min(1, s.cut + 0.022); most = 1; }
    }
    return Math.max(most, this.moveTool());
  }
  /** The tool goes only where the saved state says work is being done. */
  private moveTool(): number {
    const door = this.box.door, t = this.tool;
    if (!door) return 0;
    this.snip = Math.max(0, this.snip - 0.09);
    const all = [...this.strands.values()], busy = all.find((s) => s.line.tool === "scissors" && !s.cut) ?? all.find((s) => s.line.tool === "lens"), reading = all.filter((s) => s.line.reading);
    let goal: (Point & { angle: number; lens: boolean }) | null = null;
    if (busy) {
      const c = this.curve(busy), lens = busy.line.tool === "lens", u = lens ? 0.5 + 0.42 * Math.sin(this.now / 430) : this.small ? 0.72 : 0.5, i = Math.round(u * (c.length - 1)), p = at(c, i), q = at(c, i + 1);
      goal = { x: p[0], y: p[1], angle: Math.atan2(q[1] - p[1], q[0] - p[0]) + Math.PI / 2, lens };
    } else if (this.roaming) {
      const w = this.now / 1000;
      goal = { x: door.x + door.w / 2 + Math.sin(w * 2.6) * door.w * (this.small ? 0.8 : 1.5), y: door.y + door.h * (0.45 + 0.34 * Math.sin(w * 4.1)), angle: 0, lens: true };
    } else if (reading.length) {
      const to = this.sockets.get(reading[Math.floor(this.visit++ / 34) % reading.length]!.line.id);
      if (to) goal = { ...to, angle: 0, lens: true };
    }
    if (!goal) { this.visit = 0; if (t.show <= 0) return 0; t.show = Math.max(0, t.show - 0.09); return 1; }
    if (t.show <= 0) Object.assign(t, { x: door.x + door.w / 2, y: door.y - 10, vx: 0, vy: 0, angle: goal.angle });
    t.lens = goal.lens; t.show = Math.min(1, t.show + 0.14);
    t.vx = (t.vx + (goal.x - t.x) * 0.055) * 0.74; t.vy = (t.vy + (goal.y - t.y) * 0.055) * 0.74; t.x += t.vx; t.y += t.vy;
    t.angle += Math.atan2(Math.sin(goal.angle - t.angle), Math.cos(goal.angle - t.angle)) * 0.16;
    t.open += ((goal.lens ? 0.6 : 1) - t.open) * 0.12;
    this.look(t.x, t.y);
    return 1;
  }

  private frame = (time: number): void => {
    this.frameId = 0;
    if (this.dead || !this.visible) return;
    this.now = time;
    if (this.quiet < 16) {
      const steps = this.last ? Math.min(3, Math.round((time - this.last) / 16.67)) : 1;
      if (steps > 0) {
        let moved = 0;
        for (let i = 0; i < steps; i++) moved = this.step();
        this.last = time; this.quiet = moved < 0.06 ? this.quiet + 1 : 0;
        this.draw();
      }
      this.frameId = requestAnimationFrame(this.frame);
    } else if ([...this.strands.values()].some((s) => s.line.moving)) {
      this.last = 0;
      if (++this.skip % 2) this.draw();
      this.frameId = requestAnimationFrame(this.frame);
    }
  };

  private draw(): void {
    const g = this.pen;
    if (!g) return;
    g.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    g.clearRect(0, 0, this.width, this.height);
    g.lineCap = g.lineJoin = "round";
    for (const s of this.strands.values()) {
      if (!s.placed || (s.wait > 0 && s.fresh)) continue;
      const c = this.curve(s), { line } = s;
      const width = (this.small ? 4.4 : 7) * (line.tense ? 1 - 0.34 * ease(this.pull) : 1) * (line.thick ? (this.small ? 1.15 : 1.7) : 1) * (line.focus > 0 ? 1.35 : 1);
      g.globalAlpha = line.focus < 0 ? 0.45 : 1;
      if (!s.cut) {
        this.stroke(g, c, line.colour, width, line.dashed);
        if (line.moving && !this.still.matches) this.bead(g, c, (this.now / 620) % 1, width * 1.2);
      } else if (s.cut < 1) this.falling(g, s, c, width);
      g.globalAlpha = 1;
    }
    this.drawTool(g);
  }
  private stroke(g: CanvasRenderingContext2D, c: Curve, colour: string, width: number, dashed = false): void {
    if (c.length < 2) return;
    const trace = () => {
      g.beginPath(); g.moveTo(...c[0]!);
      for (let i = 1; i < c.length - 1; i++) g.quadraticCurveTo(c[i]![0], c[i]![1], (c[i]![0] + c[i + 1]![0]) / 2, (c[i]![1] + c[i + 1]![1]) / 2);
      g.lineTo(...c.at(-1)!); g.stroke();
    };
    if (dashed) {
      g.setLineDash(this.small ? [width * 2.2, width * 2.4] : [width * 1.7, width * 2.2]);
      g.strokeStyle = INK; g.lineWidth = width + (this.small ? 1.6 : 4); trace();
    }
    g.strokeStyle = colour; g.lineWidth = width; trace();
    g.setLineDash([]);
  }
  private bead(g: CanvasRenderingContext2D, c: Curve, u: number, radius: number): void {
    const p = at(c, Math.round(u * (c.length - 1)));
    g.fillStyle = INK; g.beginPath(); g.arc(p[0], p[1], radius, 0, 7); g.fill();
  }
  /** The far half whips back to its socket. The near half drops to the floor and is gone. */
  private falling(g: CanvasRenderingContext2D, s: Strand, c: Curve, width: number): void {
    const door = this.box.door, where = this.small ? 0.72 : 0.5, half = Math.max(2, Math.round((c.length - 1) * where)), drop = s.cut * s.cut * 900;
    const floor = door ? door.y + door.h - 4 : this.height, way = s.line.side === "l" ? -1 : 1, back = ease(s.cut * 3.6);
    const near = c.slice(0, half).map(([x, y], i): [number, number] => [x + (i / half) * s.cut * 26 * way, Math.min(y + drop * (0.35 + (i / half) * 0.9), floor - 3 + Math.sin(i * 1.7) * 3)]);
    const alpha = g.globalAlpha;
    g.globalAlpha = alpha * (s.cut < 0.7 ? 1 : (1 - s.cut) / 0.3);
    this.stroke(g, near, s.line.colour, width);
    g.globalAlpha = alpha;
    if (back < 0.97) this.stroke(g, c.slice(Math.round((c.length - 1) * (where + 0.03 + (0.97 - where) * back))), s.line.colour, width);
    const burst = Math.min(1, s.cut * 2.4), [x, y] = at(c, half), scale = this.small ? 0.6 : 1;
    if (burst >= 1 || this.still.matches) return;
    g.strokeStyle = s.line.colour; g.lineWidth = width * 0.8 * (1 - burst * 0.6);
    for (let i = 0; i < 9; i++) {
      const angle = i * 0.698 + s.line.order, from = (12 + ease(burst) * (52 + (i % 3) * 16)) * scale, to = from + 22 * (1 - burst) * scale;
      g.beginPath(); g.moveTo(x + Math.cos(angle) * from, y + Math.sin(angle) * from); g.lineTo(x + Math.cos(angle) * to, y + Math.sin(angle) * to); g.stroke();
    }
  }
  private drawTool(g: CanvasRenderingContext2D): void {
    const t = this.tool;
    if (t.show <= 0 || this.still.matches) return;
    const size = (this.small ? 0.72 : 1.12) * ease(t.show);
    const line = (width: number, draw: () => void) => { g.lineWidth = width; g.beginPath(); draw(); g.stroke(); };
    g.save();
    g.translate(t.x, t.y); g.scale(size, size); g.strokeStyle = INK;
    if (t.lens) {
      line(11, () => { g.moveTo(21, 21); g.lineTo(42, 42); });
      line(7, () => g.arc(0, 0, 29, 0, 7));
    } else {
      g.rotate(t.angle);
      const open = 0.44 * t.open * (1 - this.snip) + 0.03;
      for (const way of [1, -1]) {
        g.save(); g.rotate(open * way);
        line(8, () => { g.moveTo(-14, 0); g.lineTo(34, 0); });
        line(6.5, () => g.arc(-26, way * 5, 11, 0, 7));
        g.restore();
      }
      g.fillStyle = "#FFFFFF"; g.beginPath(); g.arc(0, 0, 2.6, 0, 7); g.fill();
    }
    g.restore();
  }
}

function crosses(a: Point, b: Point, c: [number, number], d: [number, number]): boolean {
  const turn = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) => (qx - px) * (ry - py) - (qy - py) * (rx - px);
  return turn(a.x, a.y, b.x, b.y, ...c) * turn(a.x, a.y, b.x, b.y, ...d) < 0 && turn(...c, ...d, a.x, a.y) * turn(...c, ...d, b.x, b.y) < 0;
}
