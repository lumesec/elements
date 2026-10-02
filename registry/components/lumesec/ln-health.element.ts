/**
 * <ln-health> · Network health
 * LumeSec Elements · Network · https://elements.lumesec.ai/components/network/health
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./ln-health.tsx.
 *
 * Demo data: The area scores, open issues and the simulated WAN rates are invented; nothing can be set. It
 * cannot show your own data yet; use it as a template and replace the invented data before it shows anything
 * real.
 */
import {
  LnBase,
  Stream,
  TAU,
  define,
  esc,
  fmtRate,
  icon,
  isoTime,
  reduced,
  rel,
  samplePath,
  strokePath,
  walk,
  type FxCanvas,
} from "@/lib/lumesec/network";

/** Detail of the `resolve` event. */
export interface HealthResolveDetail {
  /** The resolved issue. */
  issue: string;
  /** The new overall score. */
  score: number;
}

/** Events fired by `<ln-health>`. */
export interface LnHealthEventMap {
  /** Fires when an issue is resolved, about 1.7 s after its action is pressed. `score` is the new overall score. */
  resolve: CustomEvent<HealthResolveDetail>;
}

interface HealthArea {
  name: string;
  /** Score from 0 to 100. */
  score: number;
  note: string;
}

interface Issue {
  name: string;
  description: string;
  /** Label of the button that resolves it. */
  action: string;
  /** Index of the area it affects. */
  area: number;
  /** Points the area gains when it is resolved. */
  gain: number;
}

interface OpenIssue extends Issue {
  id: number;
  /** The resolving action is running. */
  busy?: boolean;
}

const HEALTH_AREAS: readonly HealthArea[] = [
  { name: "Internet", score: 98, note: "WAN 1 · 8 ms · 0% loss" },
  { name: "Wi-Fi", score: 81, note: "1 access point offline" },
  { name: "Switching", score: 96, note: "PoE budget at 82%" },
  { name: "Security", score: 94, note: "3,417 threats blocked today" },
  { name: "Sites", score: 78, note: "1 site unreachable" },
];

const ISSUES: readonly Issue[] = [
  {
    name: "AP Lab is offline",
    description: "Last seen 2h ago on Core Switch port 3",
    action: "Locate",
    area: 1,
    gain: 14,
  },
  {
    name: "Zurich Partner tunnel is down",
    description: "Certificate expired on 2026-09-30",
    action: "Renew certificate",
    area: 4,
    gain: 15,
  },
  {
    name: "PoE budget above 80%",
    description: "Core Switch · 126 of 150 W",
    action: "Review ports",
    area: 2,
    gain: 3,
  },
];

/** Radius of the score ring in SVG units. */
const RING_R = 58;

/** Circumference of the score ring. */
const RING_C = TAU * RING_R;

/** Base downstream and upstream rate of the internet lane in Mb/s. */
const BASE_DOWN = 520;
const BASE_UP = 96;

/** Bar colour for an area score. */
const areaColor = (score: number): string =>
  score >= 90 ? "var(--_fg2)" : score >= 80 ? "var(--_warn)" : "var(--_bad)";

/**
 * One health score for the site from five areas, with the issues that cost the most points; resolving an issue
 * raises the score.
 */
class LnHealth extends LnBase {
  private readonly areas: HealthArea[] = HEALTH_AREAS.map((area) => ({ ...area }));
  private readonly issues: OpenIssue[] = ISSUES.map((issue, index) => ({ ...issue, id: index }));
  /** Internet rates in Mb/s. */
  private rates: [down: number, up: number] = [BASE_DOWN, BASE_UP];
  private readonly stream = new Stream();

  constructor() {
    super(
      `
      :host { container-type: inline-size; }
      .card { padding: 14px; display: grid; gap: 14px; }
      .hd { justify-content: space-between; flex-wrap: wrap; }
      .top { display: grid; grid-template-columns: 132px minmax(0, 1fr); gap: 18px; align-items: center; }
      .ring { position: relative; width: 132px; height: 132px; }
      .ring svg { width: 100%; height: 100%; transform: rotate(-90deg); }
      .ring .tr { stroke: var(--_sunk); } .ring .vl { stroke: var(--_fg); transition: stroke-dashoffset 1s var(--_ease); }
      .ring div { position: absolute; inset: 0; display: grid; place-content: center; text-align: center; }
      .ring b { font-family: var(--_mono); font-size: 34px; font-weight: 500; letter-spacing: -.03em; font-variant-numeric: tabular-nums; line-height: 1; }
      .ring small { font-size: 11px; color: var(--_fg3); }
      .areas { display: grid; gap: 7px; }
      .ar { display: grid; grid-template-columns: 74px minmax(0, 1fr) 30px; gap: 10px; align-items: center; font-size: 12px; }
      .ar .n { color: var(--_fg2); } .ar .v { font-family: var(--_mono); font-size: 11.5px; text-align: right; font-variant-numeric: tabular-nums; }
      .ar .bar { height: 5px; }
      .ar small { grid-column: 2 / -1; font-size: 11px; color: var(--_fg3); margin-top: -4px; }
      .lane { position: relative; height: 40px; display: grid; grid-template-columns: auto 1fr auto; align-items: center; }
      .lane canvas.fx { position: absolute; inset: 0; width: 100%; height: 100%; }
      .lane > .a, .lane > .b { position: relative; font-size: 11.5px; padding: 4px 8px; border: 1px solid var(--_bd); border-radius: 7px; background: var(--_bg); white-space: nowrap; display: flex; gap: 6px; align-items: center; }
      .lane > .a svg, .lane > .b svg { width: 13px; height: 13px; color: var(--_fg3); }
      .lane .rt { position: absolute; left: 50%; top: -2px; transform: translateX(-50%); font-family: var(--_mono); font-size: 10.5px; color: var(--_fg3); background: var(--_bg); padding: 0 6px; font-variant-numeric: tabular-nums; white-space: nowrap; }
      .iss { display: grid; gap: 6px; }
      .is { display: grid; grid-template-columns: 8px minmax(0, 1fr) auto; gap: 4px 10px; align-items: center; padding: 9px 10px; border: 1px solid var(--_bd); border-radius: 10px; transition: opacity .4s, transform .4s var(--_ease); }
      .is.gone { opacity: 0; transform: translateX(8px); }
      .is b { font-size: 12.5px; font-weight: 600; } .is small { grid-column: 2; font-size: 11px; color: var(--_fg3); }
      .is .btn { grid-row: span 2; }
      .none { font-size: 12px; color: var(--_fg3); padding: 6px 0; }
      @container (max-width: 470px) { .top { grid-template-columns: 1fr; justify-items: center; } .areas { width: 100%; } }
      `,
      `<div class="card"><div class="hd"><div><span class="eb">Overview</span><div class="ti">Network health</div></div><span class="sub when"></span></div>
        <div class="top"><div class="ring" role="img"><svg viewBox="0 0 132 132" aria-hidden="true"><circle class="tr" cx="66" cy="66" r="${RING_R}" fill="none" stroke-width="8"/><circle class="vl" cx="66" cy="66" r="${RING_R}" fill="none" stroke-width="8" stroke-linecap="round" stroke-dasharray="${RING_C.toFixed(1)}"/></svg><div><b class="sc"></b><small>of 100</small></div></div><div class="areas"></div></div>
        <div class="lane"><canvas class="fx" aria-hidden="true"></canvas><span class="a">${icon("internet")}Internet</span><span></span><span class="rt"></span><span class="b">${icon("site")}Main site</span></div>
        <div><div class="eb" style="margin-bottom:6px">Needs attention</div><div class="iss"></div></div><div class="sr" aria-live="polite"></div></div>`,
    );
  }

  /** Overall score: the rounded mean of the area scores. */
  private score(): number {
    return Math.round(this.areas.reduce((sum, area) => sum + area.score, 0) / this.areas.length);
  }

  protected override init(): void {
    this.$(".iss").addEventListener("click", (event) => {
      const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>(".btn") : null;
      const card = button?.closest<HTMLElement>(".is");
      if (!button || !card) return;
      const id = Number(card.dataset.k);
      const issue = this.issues.find((other) => other.id === id);
      const keyboardFocus = this.root.activeElement === button;
      if (!issue || issue.busy) return;
      issue.busy = true;
      button.disabled = true;
      button.textContent = "Working…";
      setTimeout(
        () => {
          const area = this.areas[issue.area];
          area.score = Math.min(100, area.score + issue.gain);
          area.note = `Resolved · ${isoTime()}`;
          this.root.querySelector(`.is[data-k="${id}"]`)?.classList.add("gone");
          // remove the row after its fade-out
          setTimeout(() => this.removeIssue(issue, keyboardFocus), reduced() ? 0 : 400);
          this.paintTop();
        },
        reduced() ? 50 : 1300,
      );
    });

    this.paint();

    this.every(1200, () => {
      this.rates = [walk(this.rates[0], BASE_DOWN, 0.12), walk(this.rates[1], BASE_UP, 0.12)];
      this.paintRates();
    });
  }

  /** Drop a resolved issue, keep keyboard focus in the list and announce the new score. */
  private removeIssue(issue: OpenIssue, hadFocus: boolean): void {
    const at = this.issues.indexOf(issue);
    this.issues.splice(at, 1);
    this.paint();
    // the pressed button is gone: move focus to the button that took its place, unless focus went elsewhere
    const focusLost = !this.root.activeElement && (!document.activeElement || document.activeElement === document.body);
    if (hadFocus && focusLost) {
      const buttons = this.$$<HTMLButtonElement>(".is .btn");
      const next: HTMLButtonElement | undefined = at < buttons.length ? buttons[at] : buttons[buttons.length - 1];
      next?.focus({ preventScroll: true });
    }
    this.$(".sr").textContent = `${issue.name} resolved. Health score ${this.score()}.`;
    this.emit<HealthResolveDetail>("resolve", { issue: issue.name, score: this.score() });
  }

  private paintRates(): void {
    this.$(".rt").textContent = `↓ ${fmtRate(this.rates[0])} · ↑ ${fmtRate(this.rates[1])}`;
  }

  private paint(): void {
    this.paintTop();
    this.paintRates();
    // the list is rebuilt, so remember which issue had focus
    const focusedId = this.root.activeElement?.closest<HTMLElement>(".is")?.dataset.k;
    const html = this.issues
      .map(
        (issue) =>
          `<div class="is" data-k="${issue.id}"><span class="dot" style="--c:${issue.gain > 10 ? "var(--_bad)" : "var(--_warn)"}"></span><b>${esc(issue.name)}</b><button class="btn" type="button"${issue.busy ? " disabled" : ""}>${issue.busy ? "Working…" : esc(issue.action)}</button><small>${esc(issue.description)}</small></div>`,
      )
      .join("");
    this.$(".iss").innerHTML = html || '<div class="none">Nothing needs attention right now.</div>';
    if (focusedId != null) {
      this.root.querySelector<HTMLButtonElement>(`.is[data-k="${focusedId}"] .btn`)?.focus({ preventScroll: true });
    }
  }

  /** Score ring, timestamp and area bars. */
  private paintTop(): void {
    const score = this.score();
    this.$(".sc").textContent = String(score);
    this.$<SVGCircleElement>(".vl").style.strokeDashoffset = (RING_C * (1 - score / 100)).toFixed(1);
    this.$(".ring").setAttribute("aria-label", `Health score ${score} of 100`);
    this.$(".when").textContent = `Updated ${isoTime()}`;
    this.$(".areas").innerHTML = this.areas
      .map(
        (area) =>
          `<div class="ar"><span class="n">${area.name}</span><span class="bar"><i style="width:${area.score}%;--c:${areaColor(area.score)}"></i></span><span class="v">${area.score}</span><small>${esc(area.note)}</small></div>`,
      )
      .join("");
  }

  protected override frame(_t: number, dt: number): boolean {
    const canvas = this.$<FxCanvas>("canvas.fx");
    const g = canvas._g;
    if (!g) return false;
    const palette = this.P;
    const source = rel(this.$(".lane .a"), canvas);
    const target = rel(this.$(".lane .b"), canvas);
    // 4 px below the middle, clear of the rate label
    const y = (canvas._h ?? 0) / 2 + 4;
    g.clearRect(0, 0, canvas._w ?? 0, canvas._h ?? 0);
    const path = samplePath([[source.r, y], [target.l, y]], 2);
    strokePath(g, path, palette.bd2, 1.25);
    this.stream.step(dt, path, this.rates[0], this.rates[1], 70);
    this.stream.draw(g, palette, path, this.dpr, 1, 2.2);
    return !reduced();
  }
}

define("ln-health", LnHealth);

declare global {
  interface HTMLElementTagNameMap {
    "ln-health": LnHealth;
  }
}

export { LnHealth };
