/**
 * <ln-speedtest> · Speed test
 * LumeSec Elements · Network · https://elements.lumesec.ai/components/network/speedtest
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./ln-speedtest.tsx.
 *
 * Data: set `measure` to your own test (an async function that reports progress and resolves with the result)
 * and Run test measures for real; set `data` (property, or JSON in the attribute) to show finished results
 * without running. Without either, the results on load are invented and Run test plays a simulation that
 * measures nothing.
 */
import { finite, isRecord, readJson, rows, text, toDate } from "@/lib/lumesec/data";
import {
  LnBase,
  Stream,
  define,
  esc,
  icon,
  isoTime,
  reduced,
  rel,
  samplePath,
  strokePath,
  type FxCanvas,
  type SampledPath,
} from "@/lib/lumesec/network";

/** A finished speed test: the shape of `data` entries and of the value `measure` resolves with. */
export type LnSpeedtestDatum = {
  /** Download rate in Mbit/s. */
  down: number;
  /** Upload rate in Mbit/s. */
  up: number;
  /** Round-trip latency in ms. */
  ping: number;
  /** Latency variation in ms; shown as "—" without it. */
  jitter?: number;
  /** Name of the test server, shown at the far end of the lane. */
  server?: string;
  /** When the test ran: an ISO string, epoch ms or a `Date`. */
  date?: string | number | Date;
};

/** What a measurement is doing, as reported to the `measure` progress callback. */
export type LnSpeedtestPhase = "ping" | "download" | "upload";

/** The progress callback `measure` receives: the current phase and its latest value, in ms for ping and Mbit/s otherwise. */
export type LnSpeedtestProgress = (phase: LnSpeedtestPhase, value: number) => void;

/** Your speed test, set as `measure`: runs the test, reports progress and resolves with the result. */
export type LnSpeedtestMeasure = (progress: LnSpeedtestProgress) => Promise<LnSpeedtestDatum>;

/** Detail of `result`. */
export interface LnSpeedtestResultDetail {
  /** Latency in ms. */
  ping: number;
  /** Download rate in Mb/s. */
  down: number;
  /** Upload rate in Mb/s. */
  up: number;
  /** Latency variation in ms; `null` when your result has none. */
  jitter: number | null;
  /** The test server's name; `null` when your result has none. */
  server: string | null;
  /** When the test finished, as an ISO string. */
  date: string;
  /** True when the run was the built-in simulation (no `measure` set) and the figures are invented. */
  simulated: boolean;
}

/** Events fired by `<ln-speedtest>`. */
export interface LnSpeedtestEventMap {
  /** A run finished. `ping` is in ms; `down` and `up` are in Mb/s. */
  result: CustomEvent<LnSpeedtestResultDetail>;
}

/** What a run is measuring; empty while idle. */
type Phase = "" | LnSpeedtestPhase;

/** A throughput leg of a simulated run: the result slot it fills, its name and its simulated peak in Mb/s. */
type Leg = [slot: number, name: "download" | "upload", peak: number];

/** The sampled lane and the canvas width it was sampled for. */
interface LanePath extends SampledPath {
  width: number;
}

/** A parsed result. */
interface Result {
  down: number;
  up: number;
  ping: number;
  jitter: number | null;
  server: string | null;
  date: Date | null;
}

/** Normalises one result: a record with finite `down`, `up` and `ping` (negative values count as 0); otherwise null. */
const parseResult = (entry: unknown): Result | null => {
  if (!isRecord(entry)) return null;
  const down = finite(entry.down, NaN);
  const up = finite(entry.up, NaN);
  const ping = finite(entry.ping, NaN);
  if (!Number.isFinite(down) || !Number.isFinite(up) || !Number.isFinite(ping)) return null;
  const jitter = finite(entry.jitter, NaN);
  const server = text(entry.server).trim();
  return {
    down: Math.max(0, down),
    up: Math.max(0, up),
    ping: Math.max(0, ping),
    jitter: Number.isFinite(jitter) ? Math.max(0, jitter) : null,
    server: server || null,
    date: toDate(entry.date),
  };
};

/**
 * Normalises `data`: one result, or a list of results newest first. Invalid entries are dropped (a single invalid
 * result gives an empty list); anything else gives null.
 */
const parseResults = (value: unknown): Result[] | null => {
  if (isRecord(value)) {
    const one = parseResult(value);
    return one ? [one] : [];
  }
  return rows(value, parseResult);
};

/** A result as the `data` property returns it. */
const toDatum = (r: Result): LnSpeedtestDatum => ({
  down: r.down,
  up: r.up,
  ping: r.ping,
  ...(r.jitter === null ? {} : { jitter: r.jitter }),
  ...(r.server === null ? {} : { server: r.server }),
  ...(r.date === null ? {} : { date: r.date.toISOString() }),
});

/** The invented results on load without `data` or `measure`, newest first. */
const DEMO: readonly Result[] = [
  { down: 942, up: 921, ping: 8, jitter: 1.2, server: "Frankfurt", date: new Date("2026-10-01T22:00") },
  { down: 938, up: 917, ping: 7, jitter: 0.9, server: "Frankfurt", date: new Date("2026-09-30T22:00") },
  { down: 941, up: 920, ping: 8, jitter: 1.1, server: "Frankfurt", date: new Date("2026-09-29T22:00") },
];

/** How many results the history keeps. */
const KEEP = 3;

const pad2 = (n: number): string => String(n).padStart(2, "0");

/** Local date and time: "2026-09-30 22:00". */
const stamp = (d: Date): string =>
  `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;

/** When a result was taken, for the line under the big figure: "just now", a stamp, or "last test" without a date. */
const when = (d: Date | null): string => (!d ? "last test" : Date.now() - d.getTime() < 6e4 ? "just now" : stamp(d));

/** A rate in Mb/s without its unit: whole numbers from 10 Mb/s up, one decimal below. */
const rateText = (mbps: number): string => (mbps >= 10 ? String(Math.round(mbps)) : mbps.toFixed(1));

/** A time in ms without its unit: whole numbers as they are, one decimal below 10 ms. */
const msText = (ms: number): string => (Number.isInteger(ms) || ms >= 10 ? String(Math.round(ms)) : ms.toFixed(1));

/**
 * Speed test that measures latency, then download and upload against a test server, and keeps the three latest
 * results for comparison.
 */
class LnSpeedtest extends LnBase {
  static observedAttributes = ["data", "label", "site"];

  private phase: Phase = "";
  /** Download and upload rate in Mb/s during a run, for the traffic in the lane. */
  private rate: [down: number, up: number] = [0, 0];
  private readonly stream = new Stream();
  private lanePath: LanePath | null = null;
  /** The results shown, newest first: the first fills the figures, all of them the history. */
  private results: Result[] = DEMO.map((r) => ({ ...r }));
  /** True once `data` or `measure` is set: nothing invented is shown. */
  private real = false;
  /** True while `data` holds your results. */
  private hasData = false;
  /** Your test from `measure`. */
  private fn: LnSpeedtestMeasure | null = null;
  /** The run in progress, so a second `run()` joins it. */
  private running: Promise<LnSpeedtestDatum> | null = null;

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
      `, `<div class="card"><div class="hd"><div><span class="eb">Speed test</span><div class="ti"></div></div><button class="btn pri" type="button">${icon("play")}Run test</button></div>
        <div class="big"><b class="v"></b><span class="u"></span></div><div class="ph" aria-live="polite"></div>
        <div class="lane"><canvas class="fx" aria-hidden="true"></canvas><span class="a"></span><span class="b"></span></div>
        <div class="res"><div><small>Ping</small><b class="r0"></b></div><div><small>Jitter</small><b class="r1"></b></div><div><small>Download</small><b class="r2"></b></div><div><small>Upload</small><b class="r3"></b></div></div>
        <div class="hist"></div></div>`);
  }

  protected override init(): void {
    // a failed run already says so in the phase line
    this.$(".pri").addEventListener("click", () => void this.run().catch(() => undefined));
    this.show();
  }

  attributeChangedCallback(name: string): void {
    if (name === "data") this.load(parseResults(readJson(this)));
    else if (this._inited) this.labels();
  }

  /** Your results, newest first, including runs measured since; `null` while the element shows demo results. Setting it redraws. */
  get data(): LnSpeedtestDatum[] | null {
    return this.real ? this.results.map(toDatum) : null;
  }

  set data(value: LnSpeedtestDatum | readonly LnSpeedtestDatum[] | null) {
    this.load(parseResults(value));
  }

  /**
   * Your speed test. `run()` and Run test call it with a progress callback, animate the figure and the lane from
   * its reports and show the result it resolves with. `null` (the default) leaves Run test simulated, or hides it
   * while `data` is set.
   */
  get measure(): LnSpeedtestMeasure | null {
    return this.fn;
  }

  set measure(fn: LnSpeedtestMeasure | null) {
    const wasReal = this.real;
    this.fn = typeof fn === "function" ? fn : null;
    this.real = this.hasData || this.fn !== null;
    if (this.real !== wasReal) this.results = this.real ? [] : DEMO.map((r) => ({ ...r }));
    if (this._inited && !this.running) this.show();
  }

  /** Show your results, or the demo results (or none, with `measure` set) for `null`. */
  private load(list: Result[] | null): void {
    this.hasData = list !== null;
    this.real = this.hasData || this.fn !== null;
    this.results = list ? list.slice(0, KEEP) : this.real ? [] : DEMO.map((r) => ({ ...r }));
    if (this._inited && !this.running) this.show();
  }

  /** The title, the lane ends and Run test, which hides while only `data` is set (there is nothing to run). */
  private labels(): void {
    const demo = !this.real;
    this.$(".ti").textContent = this.getAttribute("label") || (demo ? "WAN 1 · Fibre" : "Internet");
    this.$(".lane .a").textContent = this.getAttribute("site") || (demo ? "Main site" : "This network");
    this.$(".lane .b").textContent = this.results[0]?.server ?? (demo ? "Frankfurt" : "Test server");
    this.$(".pri").hidden = this.real && !this.fn;
    // the lane runs between the labels; measure it again
    this.lanePath = null;
    this.kick();
  }

  /** Render the latest result, the history and the labels. */
  private show(): void {
    this.labels();
    const latest = this.results[0];
    const cells = latest
      ? [`${msText(latest.ping)} ms`, latest.jitter === null ? "—" : `${msText(latest.jitter)} ms`, `${rateText(latest.down)} Mb/s`, `${rateText(latest.up)} Mb/s`]
      : ["—", "—", "—", "—"];
    cells.forEach((cell, slot) => {
      this.$(`.r${slot}`).textContent = cell;
    });
    this.$(".v").textContent = latest ? rateText(latest.down) : "—";
    this.$(".u").textContent = latest ? `Mb/s down · ${when(latest.date)}` : "Mb/s down · no test yet";
    this.$(".ph").textContent = !this.real
      ? "Test server: Frankfurt · 3 hops away"
      : latest?.server
        ? `Test server: ${latest.server}`
        : latest
          ? ""
          : this.fn
            ? "Run a test to measure this connection."
            : "No results";
    this.$(".hist").innerHTML = this.results
      .slice(0, KEEP)
      .map(
        (r) =>
          `<div><span>${r.date ? stamp(r.date) : "—"}</span><span class="pg">${esc(msText(r.ping))} ms</span><span>↓ ${esc(rateText(r.down))}</span><span>↑ ${esc(rateText(r.up))}</span></div>`,
      )
      .join("");
  }

  /**
   * Runs a test and returns a promise for its result. Same as Run test. With `measure` set it runs your test;
   * without it, a simulation that measures nothing (`simulated: true` in the `result` event). With only `data`
   * set there is nothing to run and the promise rejects. Calling it during a run returns the running test.
   */
  run(): Promise<LnSpeedtestDatum> {
    this.running ??= this.execute().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async execute(): Promise<LnSpeedtestDatum> {
    const fn = this.fn;
    if (this.real && !fn) throw new Error("<ln-speedtest>: set `measure` to run a test; `data` only shows results.");
    const button = this.$<HTMLButtonElement>(".pri");
    button.disabled = true;
    for (const slot of [0, 1, 2, 3]) this.$(`.r${slot}`).textContent = "—";
    let result: Result;
    try {
      result = fn ? await this.measured(fn) : await this.simulate();
    } catch (error) {
      this.phase = "";
      this.rate = [0, 0];
      this.show();
      this.$(".ph").textContent = `Test failed${error instanceof Error && error.message ? ` · ${error.message}` : ""}`;
      button.disabled = false;
      throw error;
    }
    this.phase = "";
    this.rate = [0, 0];
    this.results = [result, ...this.results].slice(0, KEEP);
    this.show();
    this.$(".ph").textContent = `Done · ${isoTime()}`;
    button.disabled = false;
    this.emit<LnSpeedtestResultDetail>("result", {
      ping: result.ping,
      down: result.down,
      up: result.up,
      jitter: result.jitter,
      server: result.server,
      date: (result.date ?? new Date()).toISOString(),
      simulated: !fn,
    });
    return toDatum(result);
  }

  /** Your test: show its progress reports, then validate what it resolves with. */
  private async measured(fn: LnSpeedtestMeasure): Promise<Result> {
    const value = this.$(".v");
    const unit = this.$(".u");
    const phaseLine = this.$(".ph");
    const slotOf: Record<LnSpeedtestPhase, number> = { ping: 0, download: 2, upload: 3 };
    const format = (phase: LnSpeedtestPhase, v: number): string => (phase === "ping" ? msText(v) : rateText(v));
    value.textContent = "—";
    unit.textContent = "";
    phaseLine.textContent = "Starting test…";
    let current: LnSpeedtestPhase | null = null;
    let latest = 0;
    let done = false;
    const progress: LnSpeedtestProgress = (phase, raw) => {
      if (done || !Object.hasOwn(slotOf, phase)) return;
      const v = Math.max(0, finite(raw, 0));
      if (phase !== current) {
        // the finished phase keeps its last figure in its cell until the result replaces it
        if (current) this.$(`.r${slotOf[current]}`).textContent = `${format(current, latest)} ${current === "ping" ? "ms" : "Mb/s"}`;
        current = phase;
        this.phase = phase;
        phaseLine.textContent = phase === "ping" ? "Measuring latency…" : `Testing ${phase}…`;
        unit.textContent = phase === "ping" ? "ms ping" : `Mb/s ${phase === "download" ? "down" : "up"}`;
      }
      latest = v;
      value.textContent = format(phase, v);
      this.rate = phase === "ping" ? [0.5, 0.5] : phase === "download" ? [v, 2] : [2, v];
      this.kick();
    };
    try {
      const result = parseResult(await fn(progress));
      if (!result) throw new Error("measure() resolved without finite down, up and ping");
      result.date ??= new Date();
      return result;
    } finally {
      done = true;
    }
  }

  /** The demo run: invented figures around 8 ms, 940 Mb/s down and 915 Mb/s up, played over about 6 s. */
  private async simulate(): Promise<Result> {
    const sleep = (ms: number): Promise<void> =>
      new Promise((resolve) => {
        setTimeout(resolve, reduced() ? 20 : ms);
      });
    const value = this.$(".v");
    const unit = this.$(".u");
    const phaseLine = this.$(".ph");
    const result = (slot: number): HTMLElement => this.$(`.r${slot}`);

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
    const jitter = Number((0.8 + Math.random()).toFixed(1));
    result(0).textContent = `${ping} ms`;
    result(1).textContent = `${jitter} ms`;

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
    return {
      ping,
      jitter,
      down: Math.round(legs[0][2]),
      up: Math.round(legs[1][2]),
      server: "Frankfurt",
      date: new Date(),
    };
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
