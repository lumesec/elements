/**
 * <ln-link> · Link
 * LumeSec Elements · Network · https://elements.lumesec.ai/components/network/link
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./ln-link.tsx.
 *
 * Demo data: The link, its rates and the cable test result are invented and simulated; nothing can be set. It
 * cannot show your own data yet; use it as a template and replace the invented data before it shows anything
 * real.
 */
import {
  LnBase,
  Stream,
  define,
  fmtRate,
  icon,
  reduced,
  rgba,
  samplePath,
  walk,
  type FxCanvas,
  type SampledPath,
} from "@/lib/lumesec/network";

/** Events fired by `<ln-link>`. */
export interface LnLinkEventMap {
  /** The cable test finished. The demo always reports `ok: true`. */
  cabletest: CustomEvent<{ ok: boolean }>;
}

/** Download and upload rate in Mb/s. */
type Rates = [down: number, up: number];

/** The sampled cable and the canvas width it was sampled for. */
interface WirePath extends SampledPath {
  width: number;
}

/** Link capacity in Mb/s (10 Gb/s). */
const CAPACITY = 10000;

/** The four wire pairs of a twisted-pair cable. */
const PAIRS = ["1–2", "3–6", "4–5", "7–8"];

/**
 * One cable between two switch ports with speed, duplex, live rates in both directions and utilisation, plus a
 * test of all four pairs.
 */
class LnLink extends LnBase {
  private readonly stream = new Stream();
  /** Current download and upload rate in Mb/s. */
  private rates: Rates = [210, 160];
  private wirePath: WirePath | null = null;

  constructor() {
    super(`
      :host { container-type: inline-size; }
      .card { padding: 14px; display: grid; gap: 14px; }
      .ends { display: grid; grid-template-columns: minmax(0, 1fr) minmax(70px, 1.4fr) minmax(0, 1fr); align-items: center; gap: 0; }
      .end { display: flex; align-items: center; gap: 8px; min-width: 0; padding: 8px; border: 1px solid var(--_bd); border-radius: 10px; background: var(--_bg); }
      .end .ibx { width: 30px; height: 30px; border-radius: 8px; background: var(--_sunk); display: grid; place-items: center; color: var(--_fg2); flex: none; }
      .end .ibx svg { width: 17px; height: 17px; }
      .end div { min-width: 0; } .end b { display: block; font-size: 12px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .end small { display: block; font-family: var(--_mono); font-size: 10.5px; color: var(--_fg3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .wire { position: relative; height: 56px; }
      .wire canvas.fx { position: absolute; inset: 0; width: 100%; height: 100%; }
      .wire .sp { position: absolute; left: 50%; top: 0; transform: translateX(-50%); font-family: var(--_mono); font-size: 10.5px; color: var(--_fg3); background: var(--_bg); padding: 0 5px; white-space: nowrap; }
      .stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
      .stats div { border: 1px solid var(--_bd); border-radius: 9px; padding: 8px 10px; }
      .stats small { display: block; font-size: 11px; color: var(--_fg3); }
      .stats b { font-family: var(--_mono); font-size: 14px; font-weight: 500; font-variant-numeric: tabular-nums; }
      .pairs { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
      .pairs span { display: grid; gap: 2px; padding: 7px 8px; border-radius: 8px; background: var(--_sunk); font-size: 11px; color: var(--_fg3); }
      .pairs b { font-family: var(--_mono); font-size: 11.5px; color: var(--c, var(--_fg)); font-weight: 500; }
      .row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
      /* narrow: the port icons go so the names fit, and the wire keeps just enough room for its label */
      @container (max-width: 460px) { .ends { grid-template-columns: minmax(0, 1fr) 72px minmax(0, 1fr); } .end .ibx { display: none; } .stats { grid-template-columns: 1fr 1fr; } .pairs { grid-template-columns: 1fr 1fr; } }
      `, `<div class="card"><div class="hd" style="justify-content:space-between"><div><span class="eb">Link</span><div class="ti">Core Switch → Server Switch</div></div><span class="pill" style="--c:var(--_ok)"><i class="dot" style="--c:var(--_ok)"></i>10 Gb/s · full duplex</span></div>
        <div class="ends"><div class="end"><span class="ibx">${icon("switch")}</span><div><b>Core Switch</b><small>Port 26 · SFP+</small></div></div><div class="wire"><canvas class="fx" aria-hidden="true"></canvas><span class="sp">DAC · 3 m</span></div><div class="end"><span class="ibx">${icon("switch")}</span><div><b>Server Switch</b><small>Port 1 · SFP+</small></div></div></div>
        <div class="stats"><div><small>Down</small><b class="d"></b></div><div><small>Up</small><b class="u"></b></div><div><small>Utilisation</small><b class="ut"></b></div></div>
        <div class="row"><button class="btn" type="button" data-a="test">${icon("bolt")}Run cable test</button><span class="sub tr" aria-live="polite">Last test 2026-09-28 · all pairs OK</span></div><div class="pairs" hidden></div></div>`);
  }

  protected override init(): void {
    this.every(1000, () => {
      this.rates = [walk(this.rates[0], 210, 0.25), walk(this.rates[1], 160, 0.25)];
      this.paint();
    });
    this.paint();
    this.$('[data-a="test"]').addEventListener("click", () => this.test());
  }

  private paint(): void {
    this.$(".d").textContent = fmtRate(this.rates[0]);
    this.$(".u").textContent = fmtRate(this.rates[1]);
    // utilisation is the busier direction as a share of the capacity
    this.$(".ut").textContent = `${((Math.max(...this.rates) / CAPACITY) * 100).toFixed(1)}%`;
  }

  /** Tests the pairs one after another; each reports its length. */
  private test(): void {
    const pairs = this.$(".pairs");
    const button = this.$<HTMLButtonElement>('[data-a="test"]');
    const status = this.$(".tr");
    pairs.hidden = false;
    button.disabled = true;
    status.textContent = "Testing pairs…";
    pairs.innerHTML = PAIRS.map((pair) => `<span>Pair ${pair}<b>—</b></span>`).join("");
    const cells = this.$$(".pairs span");
    const results = this.$$(".pairs b");
    cells.forEach((cell, k) => {
      setTimeout(
        () => {
          results[k].textContent = `OK · ${(2.8 + k * 0.1).toFixed(1)} m`;
          cell.style.setProperty("--c", "var(--_ok)");
          if (k !== 3) return;
          button.disabled = false;
          status.textContent = `Tested ${new Date().toISOString().slice(0, 10)} · all pairs OK`;
          this.emit<{ ok: boolean }>("cabletest", { ok: true });
        },
        reduced() ? 10 : 500 + k * 450,
      );
    });
  }

  protected override frame(_t: number, dt: number): boolean {
    const canvas = this.$<FxCanvas>("canvas.fx");
    const ctx = canvas._g;
    if (!ctx) return false;
    const palette = this.P;
    const width = canvas._w ?? 0;
    const height = canvas._h ?? 0;
    const y = height / 2 + 4;
    const path =
      this.wirePath?.width === width ? this.wirePath : (this.wirePath = { ...samplePath([[0, y], [width, y]], 2), width });
    ctx.clearRect(0, 0, width, height);
    ctx.strokeStyle = rgba(palette.bd2);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
    this.stream.step(dt, path, this.rates[0], this.rates[1], 70);
    this.stream.draw(ctx, palette, path, this.dpr, 1, 4.5);
    return !reduced();
  }
}

define("ln-link", LnLink);

declare global {
  interface HTMLElementTagNameMap {
    "ln-link": LnLink;
  }
}

export { LnLink };
