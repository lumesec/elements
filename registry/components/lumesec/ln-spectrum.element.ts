/**
 * <ln-spectrum> · Channel scan
 * LumeSec Elements · Network · https://elements.lumesec.ai/components/network/spectrum
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./ln-spectrum.tsx.
 *
 * Demo data: The channel scan of neighbouring networks is invented; nothing can be set. It cannot show your
 * own data yet; use it as a template and replace the invented data before it shows anything real.
 */
import { LnBase, define, ease, esc, hash, icon, lerp, reduced } from "@/lib/lumesec/network";

/** Wi-Fi band in GHz. */
export type SpectrumBand = "2.4" | "5" | "6";

/** Detail of the `channel` event. */
export interface SpectrumChannelDetail {
  band: SpectrumBand;
  channel: number;
}

/** Events fired by `<ln-spectrum>`. */
export interface LnSpectrumEventMap {
  /**
   * Fires after the network has moved to a cleaner channel. Not fired when the current channel is already the
   * cleanest.
   */
  channel: CustomEvent<SpectrumChannelDetail>;
}

/** A network heard in the scan. */
interface WifiNetwork {
  ssid: string;
  /** Channel number; fractional while your network glides to a new channel. */
  channel: number;
  /** Channel width in MHz. */
  width: number;
  /** Signal strength in dBm. */
  rssi: number;
}

interface BandSpec {
  /** Centre frequency in MHz of a channel number. */
  frequency: (channel: number) => number;
  /** Lowest plotted frequency in MHz. */
  lo: number;
  /** Highest plotted frequency in MHz. */
  hi: number;
  /** Channels labelled on the axis. */
  ticks: readonly number[];
  /** Channels the optimiser may move your network to. */
  candidates: readonly number[];
  /** Your network. */
  own: WifiNetwork;
  neighbours: readonly WifiNetwork[];
}

const SPEC: Record<SpectrumBand, BandSpec> = {
  "5": {
    frequency: (channel) => 5000 + 5 * channel,
    lo: 5160,
    hi: 5845,
    ticks: [36, 52, 100, 116, 132, 149, 165],
    candidates: [42, 58, 106, 122, 138, 155],
    own: { ssid: "LumeSec Staff", channel: 42, width: 80, rssi: -38 },
    neighbours: [
      { ssid: "Office 2F", channel: 58, width: 80, rssi: -61 },
      { ssid: "Cafe Guest", channel: 36, width: 20, rssi: -72 },
      { ssid: "Neighbour 5G", channel: 46, width: 40, rssi: -64 },
      { ssid: "Printer Direct", channel: 149, width: 20, rssi: -80 },
      { ssid: "Lab Mesh", channel: 106, width: 80, rssi: -74 },
      { ssid: "Hotel WLAN", channel: 120, width: 20, rssi: -83 },
    ],
  },
  "2.4": {
    frequency: (channel) => 2407 + 5 * channel,
    lo: 2400,
    hi: 2484,
    ticks: [1, 3, 5, 7, 9, 11, 13],
    candidates: [1, 6, 11],
    own: { ssid: "LumeSec Staff", channel: 6, width: 22, rssi: -44 },
    neighbours: [
      { ssid: "Cafe Guest", channel: 1, width: 22, rssi: -66 },
      { ssid: "Office 2F", channel: 1, width: 22, rssi: -71 },
      { ssid: "Neighbour", channel: 6, width: 22, rssi: -69 },
      { ssid: "Smart TV", channel: 11, width: 22, rssi: -78 },
      { ssid: "Hotel WLAN", channel: 9, width: 22, rssi: -82 },
    ],
  },
  "6": {
    frequency: (channel) => 5950 + 5 * channel,
    lo: 5940,
    hi: 7130,
    ticks: [1, 49, 97, 145, 193, 233],
    candidates: [15, 47, 79, 111, 143, 175, 207],
    own: { ssid: "LumeSec Staff", channel: 47, width: 160, rssi: -46 },
    neighbours: [
      { ssid: "Office 2F", channel: 15, width: 160, rssi: -74 },
      { ssid: "Lab Mesh", channel: 111, width: 160, rssi: -81 },
    ],
  },
};

/** Signal levels with a grid line and a label, in dBm. */
const GRID_LEVELS = [-40, -60, -80];

const isBand = (value: string | undefined): value is SpectrumBand => value === "2.4" || value === "5" || value === "6";

/** True when a neighbour's channel overlaps a channel of the given width. */
const overlaps = (spec: BandSpec, neighbour: WifiNetwork, channel: number, width: number): boolean =>
  Math.abs(spec.frequency(neighbour.channel) - spec.frequency(channel)) < (neighbour.width + width) / 2;

/**
 * Channel scan per band showing each network by width and signal; one button moves your network to the channel
 * with the least overlap.
 */
class LnSpectrum extends LnBase {
  private band: SpectrumBand = "5";
  /** Your network on the current band; its channel changes when it is optimised. */
  private own: WifiNetwork = { ...SPEC["5"].own };
  /** Phase of the idle jitter of the neighbour hills. */
  private jitterPhase = 0;

  constructor() {
    super(
      `
      :host { container-type: inline-size; }
      .card { padding: 14px; display: grid; gap: 12px; }
      .hd { justify-content: space-between; flex-wrap: wrap; }
      .plot { position: relative; height: 190px; margin-left: 34px; }
      .plot svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
      .yl, .xl { position: absolute; font-family: var(--_mono); font-size: 10px; color: var(--_fg3); font-variant-numeric: tabular-nums; white-space: nowrap; }
      .yl { right: calc(100% + 6px); transform: translateY(-50%); } .xl { top: calc(100% + 4px); transform: translateX(-50%); }
      .gl { stroke: var(--_bd3); stroke-width: 1; } .ax { stroke: var(--_bd2); stroke-width: 1; }
      .h { fill: color-mix(in srgb, var(--_fg3) 9%, transparent); stroke: var(--_fg4); stroke-width: 1.25; transition: fill .15s; }
      .h:hover, .h.on { fill: color-mix(in srgb, var(--_fg3) 20%, transparent); stroke: var(--_fg2); }
      .h.own { fill: color-mix(in srgb, var(--_fgb) 14%, transparent); stroke: var(--_fgb); stroke-width: 1.75; }
      .tip { position: absolute; pointer-events: none; transform: translate(-50%, calc(-100% - 8px)); background: var(--_fg); color: var(--_bg); font-size: 11.5px; padding: 5px 8px; border-radius: 6px; white-space: nowrap; font-variant-numeric: tabular-nums; z-index: 2; }
      .tip small { font-family: var(--_mono); opacity: .7; margin-left: 6px; }
      .row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; justify-content: space-between; margin-top: 16px; }
      .msg { font-size: 12px; color: var(--_fg3); font-variant-numeric: tabular-nums; } .msg b { color: var(--_fg); font-weight: 600; }
      `,
      `<div class="card"><div class="hd"><div><span class="eb">Wireless</span><div class="ti">Channel scan</div></div><div class="seg" role="group" aria-label="Band"><button type="button" data-b="2.4" aria-pressed="false">2.4 GHz</button><button type="button" data-b="5" aria-pressed="true">5 GHz</button><button type="button" data-b="6" aria-pressed="false">6 GHz</button></div></div>
        <div class="plot" role="img"></div><div class="row"><span class="msg" aria-live="polite"></span><button class="btn" type="button" data-a="opt">${icon("refresh")}Find a cleaner channel</button></div></div>`,
    );
  }

  protected override init(): void {
    this.$(".seg").addEventListener("click", (event) => {
      const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("button") : null;
      if (!button || !isBand(button.dataset.b)) return;
      this.band = button.dataset.b;
      for (const other of this.$$(".seg button")) other.setAttribute("aria-pressed", String(other === button));
      this.own = { ...SPEC[this.band].own };
      this.$(".msg").innerHTML = "";
      this.draw();
    });

    this.$<HTMLButtonElement>('[data-a="opt"]').addEventListener("click", () => this.optimise());

    const plot = this.$(".plot");
    plot.addEventListener("pointermove", (event) => {
      const hill = event.target instanceof Element ? event.target.closest<SVGPathElement>(".h") : null;
      for (const other of this.$$<SVGPathElement>(".h.on")) {
        if (other !== hill) other.classList.remove("on");
      }
      const tip = this.$(".tip");
      if (!hill) {
        tip.hidden = true;
        return;
      }
      hill.classList.add("on");
      const network = this.networks()[Number(hill.dataset.k)];
      const box = plot.getBoundingClientRect();
      tip.hidden = false;
      tip.innerHTML = `${esc(network.ssid)}<small>ch ${network.channel} · ${network.width} MHz · ${network.rssi} dBm</small>`;
      tip.style.left = `${event.clientX - box.left}px`;
      tip.style.top = `${event.clientY - box.top}px`;
    });
    plot.addEventListener("pointerleave", () => {
      this.$(".tip").hidden = true;
      for (const hill of this.$$<SVGPathElement>(".h.on")) hill.classList.remove("on");
    });

    // neighbours drift by up to a pixel so the scan reads as live
    this.every(1200, () => {
      this.jitterPhase = (this.jitterPhase + 1) % 6;
      this.$$<SVGPathElement>(".h:not(.own)").forEach((hill, index) => {
        const offset = hash(index + this.jitterPhase * 7) * 2 - 1;
        hill.style.transform = `translateY(${offset.toFixed(2)}px)`;
      });
    });

    this.draw();
  }

  protected override layout(): void {
    if (this._inited) this.draw();
  }

  /** Your network followed by the neighbours on the current band. */
  private networks(): WifiNetwork[] {
    return [this.own, ...SPEC[this.band].neighbours];
  }

  /** Interference score for a channel of the given width: summed strength (dBm + 100) of overlapping neighbours. */
  private overlap(channel: number, width: number): number {
    const spec = SPEC[this.band];
    return spec.neighbours
      .filter((neighbour) => overlaps(spec, neighbour, channel, width))
      .reduce((sum, neighbour) => sum + (neighbour.rssi + 100), 0);
  }

  /** Move your network to the candidate channel with the least overlap, gliding there over 900 ms. */
  private optimise(): void {
    const spec = SPEC[this.band];
    const own = this.own;
    const before = spec.neighbours.filter((neighbour) => overlaps(spec, neighbour, own.channel, own.width)).length;
    const best = spec.candidates
      .slice()
      .sort((a, b) => this.overlap(a, own.width) - this.overlap(b, own.width))[0];
    if (best === own.channel) {
      this.$(".msg").innerHTML = `<b>Channel ${own.channel} is already the cleanest</b> for ${own.width} MHz`;
      return;
    }
    const from = own.channel;
    const start = performance.now();
    const duration = reduced() ? 1 : 900;
    const button = this.$<HTMLButtonElement>('[data-a="opt"]');
    button.disabled = true;
    const step = (time: number): void => {
      const u = ease((time - start) / duration);
      own.channel = lerp(from, best, u);
      this.draw();
      if (u < 1) {
        requestAnimationFrame(step);
        return;
      }
      own.channel = best;
      this.draw();
      button.disabled = false;
      const after = spec.neighbours.filter((neighbour) => overlaps(spec, neighbour, best, own.width)).length;
      this.$(".msg").innerHTML = `<b>Moved to channel ${best}</b> · overlapping networks ${before} → ${after}`;
      this.emit<SpectrumChannelDetail>("channel", { band: this.band, channel: best });
    };
    requestAnimationFrame(step);
  }

  /** Rebuild the plot: one hill per network, as wide as its channel and as high as its signal. */
  private draw(): void {
    const plot = this.$(".plot");
    const width = plot.clientWidth;
    const height = plot.clientHeight;
    if (!width) return;
    const spec = SPEC[this.band];
    const x = (frequency: number): number => ((frequency - spec.lo) / (spec.hi - spec.lo)) * width;
    // -95 dBm sits on the axis, -30 dBm at the top
    const y = (rssi: number): number => height - ((rssi + 95) / 65) * height;
    // 2.4 GHz hills have wider shoulders
    const shoulder = this.band === "2.4" ? 0.32 : 0.12;
    const hill = (network: WifiNetwork): string => {
      const centre = spec.frequency(network.channel);
      const x0 = x(centre - network.width / 2);
      const x1 = x(centre + network.width / 2);
      const top = y(network.rssi).toFixed(1);
      const e = (x1 - x0) * shoulder;
      const n = (value: number): string => value.toFixed(1);
      return (
        `M${n(x0)},${height} C${n(x0 + e * 0.5)},${height} ${n(x0 + e * 0.4)},${top} ${n(x0 + e)},${top} ` +
        `L${n(x1 - e)},${top} C${n(x1 - e * 0.4)},${top} ${n(x1 - e * 0.5)},${height} ${n(x1)},${height}Z`
      );
    };
    const networks = this.networks();
    // weakest first, your network (index 0) last so it is drawn on top
    const order = networks
      .map((_, index) => index)
      .sort((a, b) => (a === 0 ? 1 : b === 0 ? -1 : networks[a].rssi - networks[b].rssi));
    const grid = GRID_LEVELS.map(
      (rssi) => `<line class="gl" x1="0" x2="${width}" y1="${y(rssi)}" y2="${y(rssi)}"/>`,
    ).join("");
    const hills = order
      .map((index) => `<path class="h${index ? "" : " own"}" data-k="${index}" d="${hill(networks[index])}"/>`)
      .join("");
    const yLabels = GRID_LEVELS.map((rssi) => `<span class="yl" style="top:${y(rssi)}px">${rssi}</span>`).join("");
    const xLabels = spec.ticks
      .map((channel) => `<span class="xl" style="left:${x(spec.frequency(channel))}px">${channel}</span>`)
      .join("");
    plot.innerHTML = `<svg viewBox="0 0 ${width} ${height}" aria-hidden="true">${grid}<line class="ax" x1="0" x2="${width}" y1="${height}" y2="${height}"/>${hills}</svg>
        ${yLabels}${xLabels}<div class="tip" hidden></div>`;
    const channel = Math.round(this.own.channel);
    plot.setAttribute(
      "aria-label",
      `${this.band} GHz scan: ${networks.length} networks. LumeSec Staff on channel ${channel}.`,
    );
    const message = this.$(".msg");
    if (!message.innerHTML) {
      message.innerHTML = `<b>LumeSec Staff</b> · channel ${channel} · ${this.own.width} MHz · ${networks.length - 1} neighbours heard`;
    }
  }
}

define("ln-spectrum", LnSpectrum);

declare global {
  interface HTMLElementTagNameMap {
    "ln-spectrum": LnSpectrum;
  }
}

export { LnSpectrum };
