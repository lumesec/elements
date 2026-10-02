/**
 * <hf-leaderboard> · Live leaderboard
 * LumeSec Elements · Pixel HD · https://elements.lumesec.ai/components/pixel-hd/leaderboard
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./hf-leaderboard.tsx.
 */
import {
  HF,
  bayer,
  clamp,
  define,
  fmtInt,
  h2,
  inRR,
  mix,
  now,
  reduced,
  rollText,
} from "@/lib/lumesec/pixel";

/** Demo teams and their starting scores. */
const TEAMS: readonly (readonly [name: string, score: number])[] = [
  ["Platform", 182],
  ["Payments", 171],
  ["Growth", 158],
  ["Mobile", 140],
  ["Research", 131],
  ["Infra", 119],
];

/** Row pitch in px. */
const ROW = 40;
/** Milliseconds between score updates. */
const TICK_MS = 1700;

/** A team row: name, score, its elements, current rank and the eased bar width. */
interface TeamRow {
  n: string;
  s: number;
  el: HTMLDivElement;
  rankEl: HTMLElement;
  deltaEl: HTMLElement;
  scoreEl: HTMLElement;
  rank: number;
  /** Time of the last score increase. */
  bump: number;
  /** Drawn bar width in px. */
  w: number;
  /** Timer that hides the `+n` delta again. */
  deltaTimer: number;
}

/** A trail left by a row that changed rank, from and to row tops in px. */
interface RankTrail {
  from: number;
  to: number;
  t0: number;
  up: boolean;
}

/** Live leaderboard: scores tick up, overtaking rows slide past each other with trails and the leader gets a ring. */
class HLeaderboard extends HF {
  private teams: TeamRow[] = [];
  private trails: RankTrail[] = [];
  private live = true;
  private timer = 0;
  /** Highest score; bars are scaled to it. */
  private max = 1;
  private readonly toggle = this.$<HTMLButtonElement>(".tg");

  constructor() {
    super(
      `
      :host { display: block; }
      .hd { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
      .hd b { font-size: 13.5px; font-weight: 600; }
      .hd .pbtn { margin-left: auto; }
      .ls { position: relative; }
      canvas.px { position: absolute; inset: 0; height: 100%; }
      .r { position: absolute; left: 0; right: 0; height: 38px; display: flex; align-items: center; gap: 10px; padding: 0 12px 0 8px; transition: top .7s cubic-bezier(.3,1.2,.4,1); font-size: 13.5px; }
      .r .rk { width: 22px; text-align: center; font-weight: 700; font-size: 12px; color: var(--_muted); font-variant-numeric: tabular-nums; }
      .r .nm { font-weight: 500; }
      .r .sc { margin-left: auto; font-weight: 650; font-variant-numeric: tabular-nums; }
      .r .dl { font-size: 11px; font-weight: 700; width: 24px; text-align: right; color: var(--c, transparent); }
      @media (prefers-reduced-motion: reduce) { .r { transition: none; } }
      `,
      `<div class="hd"><b class="ti"></b><button class="pbtn tg" type="button" aria-pressed="true">Live</button></div><div class="ls" role="list"><canvas class="px" aria-hidden="true"></canvas></div>`,
      2,
      0.74,
    );
    this.toggle.addEventListener("click", () => {
      this.live = !this.live;
      this.toggle.setAttribute("aria-pressed", String(this.live));
      this.toggle.textContent = this.live ? "Live" : "Paused";
    });
  }

  protected override init(): void {
    this.$(".ti").textContent = this.getAttribute("label") || "Merged PRs this quarter";
    const list = this.$(".ls");
    list.style.height = `${TEAMS.length * ROW}px`;
    this.teams = TEAMS.map(([n, s], k) => {
      const el = document.createElement("div");
      el.className = "r";
      el.setAttribute("role", "listitem");
      el.innerHTML = `<span class="rk rollslot"></span><span class="nm">${n}</span><span class="dl"></span><span class="sc rollslot"></span>`;
      list.append(el);
      return {
        n,
        s,
        el,
        rankEl: el.querySelector<HTMLElement>(".rk")!,
        deltaEl: el.querySelector<HTMLElement>(".dl")!,
        scoreEl: el.querySelector<HTMLElement>(".sc")!,
        rank: k,
        bump: -9,
        w: 0,
        deltaTimer: 0,
      };
    });
    this.order(false);
    this.timer = window.setInterval(() => this.tick(), TICK_MS);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    clearInterval(this.timer);
    this.timer = 0;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    // re-inserted: restart the updates stopped on disconnect
    if (this._inited && !this.timer) this.timer = window.setInterval(() => this.tick(), TICK_MS);
  }

  /** Add a random amount to a random team; lower teams get bigger jumps so ranks change. */
  private tick(): void {
    if (!this.live || !this._vis) return;
    const team = this.teams[Math.floor(Math.random() * this.teams.length)];
    const add = 3 + Math.floor(Math.random() * (team.rank > 2 ? 16 : 7));
    team.s += add;
    team.bump = now();
    team.deltaEl.textContent = `+${add}`;
    team.deltaEl.style.setProperty("--c", "var(--_ok)");
    clearTimeout(team.deltaTimer);
    team.deltaTimer = window.setTimeout(() => team.deltaEl.style.setProperty("--c", "transparent"), 1200);
    this.order(true);
    this.kick();
  }

  /** Sort by score, move rows to their rank and roll ranks and scores; rank changes leave trails. */
  private order(anim: boolean): void {
    const sorted = [...this.teams].sort((a, b) => b.s - a.s);
    sorted.forEach((team, k) => {
      if (anim && team.rank !== k && !reduced()) {
        this.trails.push({ from: team.rank * ROW, to: k * ROW, t0: now(), up: k < team.rank });
      }
      const prev = team.rank;
      team.rank = k;
      team.el.style.top = `${k * ROW}px`;
      rollText(team.rankEl, String(k + 1), k < prev ? -1 : 1, anim && prev !== k);
      rollText(team.scoreEl, fmtInt(team.s), 1, anim);
      team.el.setAttribute("aria-label", `${k + 1}. ${team.n}, ${team.s}`);
    });
    this.max = sorted[0].s;
  }

  protected override render(t: number, dt: number): boolean {
    const canvas = this.cv;
    if (!canvas) return false;
    const P = this.P;
    const F = this.F;
    const R0 = reduced();
    const pp = F.pitch;
    const lr = canvas.getBoundingClientRect();
    const W = this.w;
    let busy = false;
    F.clear();
    this.trails = this.trails.filter((q) => t - q.t0 < 0.9);
    for (const q of this.trails) {
      busy = true;
      const a = (t - q.t0) / 0.9;
      const x = 20;
      const y0 = Math.min(q.from, q.to) + 19;
      const y1 = Math.max(q.from, q.to) + 19;
      for (let j = Math.floor(y0 / pp); j <= y1 / pp; j++) {
        const [, y] = F.xy(0, j);
        // the trail grows from the old rank towards the new one
        const f = q.up ? (y1 - y) / (y1 - y0 || 1) : (y - y0) / (y1 - y0 || 1);
        if (f > a * 1.6) continue;
        for (let i = Math.floor((x - 2) / pp); i <= (x + 2) / pp; i++) {
          F.put(i, j, q.up ? P.ok : P.danger, (1 - a) * 0.9, (1 - a) * 0.6);
        }
      }
    }
    for (const team of this.teams) {
      const rr = team.el.getBoundingClientRect();
      const y0 = rr.top - lr.top + 3;
      const h = rr.height - 6;
      const x0 = 36;
      const wmax = W - x0 - 4;
      if (Math.abs(rr.top - lr.top - team.rank * ROW) > 0.5) busy = true;
      const target = (team.s / this.max) * wmax;
      team.w += (target - team.w) * Math.min(1, R0 ? 1 : dt * 6);
      if (Math.abs(target - team.w) > 0.3) busy = true;
      const bump = R0 ? 0 : clamp(1 - (t - team.bump) / 0.8, 0, 1);
      const top = team.rank === 0;
      if (bump > 0) busy = true;
      for (let j = Math.floor(y0 / pp); j < (y0 + h) / pp; j++) {
        for (let i = Math.floor(x0 / pp); i < (x0 + team.w) / pp; i++) {
          const [x, y] = F.xy(i, j);
          const lx = x - x0;
          const ly = y - y0;
          if (inRR(lx, ly, team.w, h, 7) > 0) continue;
          const u = lx / team.w;
          // a sheen sweeps the bar after a score increase
          const sheen = bump > 0 && Math.abs(u - (1 - bump)) < 0.022;
          if (!sheen && bayer(i, j) > 0.12 + 0.3 * u + (top ? 0.08 : 0)) continue;
          const color = sheen
            ? mix(P.ok, P.shine, 0.4)
            : mix(top ? P.warn : P.accent, P.surface, this.dark ? 0.35 : 0.45);
          F.put(i, j, color, sheen ? 1 : 0.85, sheen ? 0.7 : top ? 0.08 : 0);
        }
      }
      // leader ring
      if (top && !R0) {
        busy = true;
        const cx = 20;
        const cy = y0 + h / 2;
        for (let j = Math.floor((cy - 12) / pp); j <= (cy + 12) / pp; j++) {
          for (let i = Math.floor((cx - 12) / pp); i <= (cx + 12) / pp; i++) {
            const [x, y] = F.xy(i, j);
            const d = Math.hypot(x - cx, y - cy);
            if (Math.abs(d - 10.5) < 1 && h2(i, j) < 0.6) {
              F.put(i, j, P.warn, 0.5 + 0.5 * Math.sin(t * 3 + Math.atan2(y - cy, x - cx) * 2), 0.6);
            }
          }
        }
      }
    }
    this.flush(0.8, 4);
    return busy || (this.live && !R0);
  }
}

define("hf-leaderboard", HLeaderboard);

export { HLeaderboard };

declare global {
  interface HTMLElementTagNameMap {
    "hf-leaderboard": HLeaderboard;
  }
}
