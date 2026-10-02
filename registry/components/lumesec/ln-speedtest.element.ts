/**
 * <ln-speedtest> · Speed test
 * LumeSec Elements · Network · https://elements.lumesec.ai/components/network/speedtest
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./ln-speedtest.tsx.
 */
import {
  LnBase,
  Stream,
  define,
  icon,
  isoTime,
  reduced,
  rel,
  samplePath,
  strokePath,
  type FxCanvas,
  type SampledPath,
} from "@/lib/lumesec/network";

/** Events fired by `<ln-speedtest>`. */
export interface LnSpeedtestEventMap {
  /** A run finished. `ping` is in ms; `down` and `up` are in Mb/s. */
  result: CustomEvent<{ ping: number; down: number; up: number }>;
}

/** What a run is measuring; empty while idle. */
type Phase = "" | "ping" | "download" | "upload";

/** A throughput leg of a run: the result slot it fills, its name and its simulated peak in Mb/s. */
type Leg = [slot: number, name: "download" | "upload", peak: number];

/** The sampled lane and the canvas width it was sampled for. */
interface LanePath extends SampledPath {
  width: number;
}

/**
 * Speed test that measures latency, then download and upload against a test server, and keeps the three latest
 * results for comparison.
 */
class LnSpeedtest extends LnBase {
  private phase: Phase = "";
  /** Simulated download and upload rate in Mb/s during a run. */
  private rate: [down: number, up: number] = [0, 0];
  private readonly stream = new Stream();
  private lanePath: LanePath | null = null;

  constructor() {
    super(`
      .card { padding: 14px; display: grid; gap: 12px; }
      .hd { justify-content: space-between; }
      .big { display: flex; align-items: baseline; gap: 8px; }
      .big b { font-family: var(--_mono); font-size: 40px; font-weight: 500; letter-spacing: -.03em; font-variant-numeric: tabular-nums; line-height: 1; }
      .big span { font-size: 13px; color: var(--_fg3); }
      .ph { font-size: 12px; color: var(--_fg3); min-height: 1.4em; }
      .lane { position: relative; height: 46px; }
      .lane canvas.fx { position: absolute; inset: 0; width: 100%; height: 100%; }
      .lane span { position: absolute; top: 50%; transform: translateY(-50%); font-size: 11px; color: var(--_fg2); background: var(--_bg); padding: 2px 6px; border: 1px solid var(--_bd); border-radius: 6px; white-space: nowrap; }
      .lane .a { left: 0; } .lane .b { right: 0; }
      .res { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
      .res div { padding: 8px 10px; border-radius: 9px; background: var(--_sunk); min-width: 0; }
      .res small { display: block; font-size: 10.5px; color: var(--_fg3); }
      .res b { font-family: var(--_mono); font-size: 13px; font-weight: 500; font-variant-numeric: tabular-nums; }
      .hist { display: grid; gap: 2px; font-family: var(--_mono); font-size: 11px; color: var(--_fg3); font-variant-numeric: tabular-nums; }
      .hist div { display: grid; grid-template-columns: 1fr auto auto auto; gap: 14px; padding: 5px 2px; border-top: 1px solid var(--_bd3); }
      @media (max-width: 460px) { .res { grid-template-columns: 1fr 1fr; } .hist div { grid-template-columns: 1fr auto auto; } .hist .pg { display: none; } }
      `, `<div class="card"><div class="hd"><div><span class="eb">Speed test</span><div class="ti">WAN 1 · Fibre</div></div><button class="btn pri" type="button">${icon("play")}Run test</button></div>
        <div class="big"><b class="v">942</b><span class="u">Mb/s down · last test</span></div><div class="ph" aria-live="polite">Test server: Vienna · 3 hops away</div>
        <div class="lane"><canvas class="fx" aria-hidden="true"></canvas><span class="a">Innsbruck HQ</span><span class="b">Vienna</span></div>
        <div class="res"><div><small>Ping</small><b class="r0">8 ms</b></div><div><small>Jitter</small><b class="r1">1.2 ms</b></div><div><small>Download</small><b class="r2">942 Mb/s</b></div><div><small>Upload</small><b class="r3">921 Mb/s</b></div></div>
        <div class="hist"><div><span>2026-09-30 22:00</span><span class="pg">7 ms</span><span>↓ 938</span><span>↑ 917</span></div><div><span>2026-09-29 22:00</span><span class="pg">8 ms</span><span>↓ 941</span><span>↑ 920</span></div></div></div>`);
  }

  protected override init(): void {
    this.$(".pri").addEventListener("click", () => this.run());
  }

  /**
   * Runs a test and returns a promise that resolves when it finishes. Same as Run test. Calling it during a run
   * starts a second, overlapping run.
   */
  async run(): Promise<void> {
    const button = this.$<HTMLButtonElement>(".pri");
    button.disabled = true;
    const sleep = (ms: number): Promise<void> =>
      new Promise((resolve) => {
        setTimeout(resolve, reduced() ? 20 : ms);
      });
    const value = this.$(".v");
    const unit = this.$(".u");
    const phaseLine = this.$(".ph");
    const result = (slot: number): HTMLElement => this.$(`.r${slot}`);
    // the number part of a result cell ("942 Mb/s" → "942")
    const resultNumber = (slot: number): string => (result(slot).textContent ?? "").split(" ")[0];
    for (const slot of [0, 1, 2, 3]) result(slot).textContent = "—";

    this.phase = "ping";
    this.kick();
    phaseLine.textContent = "Measuring latency…";
    unit.textContent = "ms ping";
    this.rate = [0.5, 0.5];
    for (let k = 0; k < 8; k++) {
      value.textContent = (7 + Math.random() * 2).toFixed(0);
      await sleep(120);
    }
    const ping = 7 + Math.round(Math.random() * 2);
    result(0).textContent = `${ping} ms`;
    result(1).textContent = `${(0.8 + Math.random()).toFixed(1)} ms`;

    const legs: Leg[] = [
      [2, "download", 930 + Math.random() * 20],
      [3, "upload", 905 + Math.random() * 20],
    ];
    for (const [slot, name, peak] of legs) {
      this.phase = name;
      this.kick();
      phaseLine.textContent = `Testing ${name}…`;
      unit.textContent = `Mb/s ${name === "download" ? "down" : "up"}`;
      for (let s = 0; s <= 30; s++) {
        const x = peak * (1 - Math.exp(-s / 6)) * (0.97 + Math.random() * 0.03);
        this.rate = name === "download" ? [x, 2] : [2, x];
        value.textContent = String(Math.round(x));
        await sleep(80);
      }
      result(slot).textContent = `${Math.round(peak)} Mb/s`;
    }

    this.phase = "";
    this.rate = [0, 0];
    value.textContent = resultNumber(2);
    unit.textContent = "Mb/s down · just now";
    phaseLine.textContent = `Done · ${isoTime()}`;
    const history = this.$(".hist");
    const row = document.createElement("div");
    row.innerHTML = `<span>${new Date().toISOString().slice(0, 16).replace("T", " ")}</span><span class="pg">${ping} ms</span><span>↓ ${resultNumber(2)}</span><span>↑ ${resultNumber(3)}</span>`;
    history.prepend(row);
    if (history.children.length > 3) history.lastElementChild?.remove();
    button.disabled = false;
    this.emit<{ ping: number; down: number; up: number }>("result", {
      ping,
      down: parseInt(result(2).textContent ?? "", 10),
      up: parseInt(result(3).textContent ?? "", 10),
    });
  }

  protected override frame(_t: number, dt: number): boolean {
    const canvas = this.$<FxCanvas>("canvas.fx");
    const ctx = canvas._g;
    if (!ctx) return false;
    const palette = this.P;
    const from = rel(this.$(".lane .a"), canvas);
    const to = rel(this.$(".lane .b"), canvas);
    const width = canvas._w ?? 0;
    const height = canvas._h ?? 0;
    const y = height / 2;
    const path =
      this.lanePath?.width === width
        ? this.lanePath
        : (this.lanePath = { ...samplePath([[from.r + 4, y], [to.l - 4, y]], 2), width });
    ctx.clearRect(0, 0, width, height);
    strokePath(ctx, path, palette.bd2, 1.5);
    // throughput legs run denser, faster traffic than the latency probes
    const measuring = this.phase !== "" && this.phase !== "ping";
    const boost = measuring ? 3 : 1;
    this.stream.step(dt, path, this.rate[0] * boost, this.rate[1] * boost, measuring ? 150 : 90, measuring ? 2.6 : 1);
    this.stream.draw(ctx, palette, path, this.dpr, 1, 2.5);
    return !reduced() && (this.phase !== "" || this.stream.ps.length > 0);
  }
}

define("ln-speedtest", LnSpeedtest);

declare global {
  interface HTMLElementTagNameMap {
    "ln-speedtest": LnSpeedtest;
  }
}

export { LnSpeedtest };
