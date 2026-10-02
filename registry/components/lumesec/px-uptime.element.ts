/**
 * <px-uptime> · Uptime history
 * LumeSec Elements · Pixel Lab · https://elements.lumesec.ai/components/pixel-lab/uptime
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./px-uptime.tsx.
 */
import { PxBase, clamp, css, define, hash, mix, now, reduced } from "@/lib/lumesec/pixel";

const SERVICES = ["API", "Console", "Workflows"] as const;

/** Day status: 0 no incidents, 1 degraded, 2 outage. */
type DayStatus = 0 | 1 | 2;

/** A hovered day of one service. */
interface DayCell {
  day: number;
  service: number;
}

/** Height of one service row in px. */
const ROW_H = 56;
/** Column pitch in px; the canvas shows as many days as fit, up to 90. */
const COL_PITCH = 5;
const MAX_DAYS = 90;
/** Duration of the sweep-in in seconds. */
const REVEAL_TIME = 1.2;

/** Deterministic demo status of a service on a day. */
function dayStatus(service: number, day: number): DayStatus {
  const v = hash(service * 101.3 + day * 7.77);
  return v > 0.975 ? 2 : v > 0.93 ? 1 : 0;
}

/** Demo uptime percentage of a day. */
function dayUptime(service: number, day: number): number {
  const status = dayStatus(service, day);
  if (status === 0) return 100;
  if (status === 1) return 99.6 - hash(service + day) * 0.4;
  return 97 - hash(service * 3 + day) * 1.5;
}

/** Tooltip text for a day's status. */
function statusText(status: DayStatus, service: number, day: number): string {
  if (status === 0) return "No incidents";
  if (status === 1) return `Degraded ${Math.round(10 + hash(day + service) * 40)} min`;
  return `Outage ${Math.round(20 + hash(day * 2 + service) * 70)} min`;
}

/**
 * Ninety days of uptime per service as pixel columns swept in on load; hovering a day lifts that column across all
 * services.
 */
class Uptime extends PxBase {
  private hover: DayCell | null = null;
  /** Time the element was created; the columns sweep in from then. */
  private readonly createdAt = now();
  /** Number of days shown; 0 until the first layout. */
  private days = 0;

  constructor() {
    super(
      `
      :host { display: block; position: relative; }
      canvas.px { height: 168px; cursor: crosshair; }
      .tip { position: absolute; pointer-events: none; padding: 5px 8px; border-radius: 6px; background: var(--_fg); color: var(--_surface); font-size: 11.5px; white-space: nowrap; transform: translate(-50%, calc(-100% - 6px)); z-index: 3; }
      .ends { display: flex; justify-content: space-between; font-family: var(--_mono); font-size: 11px; color: var(--_muted); margin-top: 4px; }
      `,
      `<canvas class="px" role="img" aria-label="Uptime for the last 90 days"></canvas><div class="ends"><span class="ago"></span><span>Today</span></div><div class="tip" hidden></div>`,
    );
    const canvas = this.$("canvas");
    canvas.addEventListener("pointermove", (e) => {
      const r = canvas.getBoundingClientRect();
      this.hover = this.cellAt(e.clientX - r.left, e.clientY - r.top);
      this.updateTip();
      this.kick();
    });
    canvas.addEventListener("pointerleave", () => {
      this.hover = null;
      this.updateTip();
      this.kick();
    });
  }

  /** Average uptime of a service over the shown days. */
  private percent(service: number): number {
    let total = 0;
    for (let day = 0; day < this.days; day++) total += dayUptime(service, day);
    return total / this.days;
  }

  protected override resized(): void {
    this.days = Math.min(MAX_DAYS, Math.floor((this.w + 1) / COL_PITCH));
    this.$(".ago").textContent = `${this.days} days ago`;
  }

  private cellAt(x: number, y: number): DayCell | null {
    const day = Math.floor(x / (this.w / this.days));
    const service = Math.floor(y / ROW_H);
    if (day < 0 || day >= this.days || service < 0 || service > 2) return null;
    return { day, service };
  }

  private updateTip(): void {
    const tip = this.$(".tip");
    if (!this.hover) {
      tip.hidden = true;
      return;
    }
    const { day, service } = this.hover;
    const status = dayStatus(service, day);
    const date = new Date(Date.now() - (this.days - 1 - day) * 864e5).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
    tip.textContent = `${date} · ${SERVICES[service]} · ${statusText(status, service, day)}`;
    tip.style.left = `${clamp(((day + 0.5) * this.w) / this.days, 80, this.w - 80)}px`;
    tip.style.top = `${service * ROW_H + 22}px`;
    tip.hidden = false;
  }

  protected override render(t: number): boolean {
    const ctx = this.ctx;
    if (!this.days || !ctx) return false;
    const P = this.P;
    const still = reduced();
    const colW = this.w / this.days;
    const reveal = still ? 1 : clamp((t - this.createdAt) / REVEAL_TIME, 0, 1);
    this.clear();
    ctx.textBaseline = "alphabetic";
    SERVICES.forEach((name, service) => {
      const y0 = service * ROW_H;
      ctx.font = `500 12.5px ${getComputedStyle(this).fontFamily}`;
      ctx.fillStyle = css(P.fg);
      ctx.textAlign = "left";
      ctx.globalAlpha = 1;
      ctx.fillText(name, 0, y0 + 13);
      ctx.font = `11.5px ${this.monoFont}`;
      ctx.fillStyle = css(P.muted);
      ctx.textAlign = "right";
      ctx.fillText(`${this.percent(service).toFixed(2)}%`, this.w, y0 + 13);
      for (let day = 0; day < this.days; day++) {
        if (day / this.days > reveal) continue;
        const status = dayStatus(service, day);
        const color = [P.ok, P.warn, P.danger][status];
        const hovered = this.hover !== null && this.hover.day === day;
        const lift = hovered ? -3 : 0;
        // the sweep front glows
        const front = reveal < 1 && day / this.days > reveal - 0.05;
        const dotColor = front ? mix(color, P.shine, 0.6) : color;
        const alpha = hovered ? 1 : status ? 0.9 : 0.6;
        for (let r = 0; r < 4; r++) this.dot(day * colW + (colW - 3) / 2, y0 + 22 + r * 5 + lift, dotColor, alpha, 3);
      }
    });
    ctx.globalAlpha = 1;
    return reveal < 1;
  }
}

define("px-uptime", Uptime);

export { Uptime };

declare global {
  interface HTMLElementTagNameMap {
    "px-uptime": Uptime;
  }
}
