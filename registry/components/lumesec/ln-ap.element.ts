/**
 * <ln-ap> · Access point
 * LumeSec Elements · Network · https://elements.lumesec.ai/components/network/ap
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./ln-ap.tsx.
 *
 * Demo data: Both access points, their radios, clients and simulated airtime are invented; nothing can be set.
 * It cannot show your own data yet; use it as a template and replace the invented data before it shows
 * anything real.
 */
import {
  LnBase,
  Stream,
  TAU,
  clamp,
  define,
  esc,
  icon,
  rand,
  reduced,
  rgba,
  samplePath,
  walk,
  type FxCanvas,
} from "@/lib/lumesec/network";

/** A radio band of the access point. */
export type ApBand = "6 GHz" | "5 GHz" | "2.4 GHz";

/** Detail of the `band` event. */
export interface ApBandDetail {
  band: ApBand;
}

/** Events fired by `<ln-ap>`. */
export interface LnApEventMap {
  /** Fires when a radio is selected. */
  band: CustomEvent<ApBandDetail>;
}

interface Radio {
  band: ApBand;
  channel: number;
  /** Channel width in MHz. */
  width: number;
  /** Transmit power in dBm. */
  power: number;
  /** Airtime used by this access point, in percent. */
  own: number;
  /** Airtime used by neighbouring networks, in percent. */
  neighbours: number;
  clients: number;
}

interface AccessPoint {
  name: string;
  model: string;
  ip: string;
  radios: readonly Radio[];
}

interface ApClient {
  /** Index of the radio (and ring) the client is on. */
  radio: number;
  /** Position on the ring in radians. */
  angle: number;
  /** Demand in Mb/s. */
  rate: number;
  stream: Stream;
}

const AP_DATA: readonly AccessPoint[] = [
  {
    name: "AP Office",
    model: "AP-7 · Wi-Fi 7",
    ip: "10.0.10.12",
    radios: [
      { band: "6 GHz", channel: 37, width: 160, power: 23, own: 22, neighbours: 2, clients: 5 },
      { band: "5 GHz", channel: 44, width: 80, power: 20, own: 41, neighbours: 12, clients: 9 },
      { band: "2.4 GHz", channel: 6, width: 20, power: 12, own: 18, neighbours: 34, clients: 4 },
    ],
  },
  {
    name: "AP Lobby",
    model: "AP-7 · Wi-Fi 7",
    ip: "10.0.10.11",
    radios: [
      { band: "6 GHz", channel: 101, width: 160, power: 23, own: 6, neighbours: 1, clients: 1 },
      { band: "5 GHz", channel: 149, width: 80, power: 20, own: 17, neighbours: 9, clients: 4 },
      { band: "2.4 GHz", channel: 1, width: 20, power: 12, own: 9, neighbours: 41, clients: 3 },
    ],
  },
];

/** Ring radius per radio, in CSS pixels. */
const RING_RADII = [40, 66, 92];

/**
 * One access point's three radios: clients sit on a ring per band, and each bar splits airtime between this AP and
 * its neighbours.
 */
class LnAp extends LnBase {
  /** Index of the shown access point. */
  private apIndex = 0;
  /** Index of the selected radio. */
  private selectedRadio = 1;
  private radios: Radio[] = [];
  private clients: ApClient[] = [];

  constructor() {
    super(
      `
      :host { container-type: inline-size; }
      .card { padding: 14px; display: grid; gap: 14px; }
      .hd { justify-content: space-between; flex-wrap: wrap; }
      .body { display: grid; grid-template-columns: 200px minmax(0, 1fr); gap: 18px; align-items: center; }
      .rad { position: relative; width: 200px; height: 200px; }
      .rad canvas.fx { position: absolute; inset: 0; width: 100%; height: 100%; }
      .core { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); width: 36px; height: 36px; border-radius: 50%; background: var(--_bg); border: 1px solid var(--_bd2); display: grid; place-items: center; box-shadow: var(--_shm); }
      .core svg { width: 18px; height: 18px; }
      .bands { display: grid; gap: 6px; }
      .bd { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 6px 10px; padding: 9px 10px; border: 1px solid var(--_bd); border-radius: 10px; background: var(--_bg); text-align: left; transition: border-color .15s, background-color .15s; }
      .bd:hover { border-color: var(--_bd2); }
      .bd[aria-pressed="true"] { border-color: var(--_fg); }
      .bd b { font-size: 12.5px; font-weight: 600; } .bd small { font-family: var(--_mono); font-size: 10.5px; color: var(--_fg3); font-variant-numeric: tabular-nums; }
      .bd .cl { font-size: 11.5px; color: var(--_fg2); text-align: right; font-variant-numeric: tabular-nums; }
      .ut { grid-column: 1 / -1; display: flex; height: 6px; border-radius: 3px; overflow: hidden; background: var(--_sunk); }
      .ut i { height: 100%; transition: width .6s var(--_ease); }
      .ut .o { background: var(--_fg2); } .ut .n { background: color-mix(in srgb, var(--_fg3) 45%, transparent); }
      .lg { grid-column: 1 / -1; display: flex; gap: 12px; font-size: 11px; color: var(--_fg3); font-variant-numeric: tabular-nums; }
      @container (max-width: 470px) { .body { grid-template-columns: 1fr; justify-items: center; } .bands { width: 100%; } }
      `,
      `<div class="card"><div class="hd"><div><span class="eb">Access point</span><div class="ti"><span class="nm"></span> <span class="sub mo"></span></div></div><div class="seg" role="group" aria-label="Access point">${AP_DATA.map((ap, index) => `<button type="button" data-k="${index}" aria-pressed="${!index}">${esc(ap.name)}</button>`).join("")}</div></div>
        <div class="body"><div class="rad"><canvas class="fx" aria-hidden="true"></canvas><span class="core">${icon("ap")}</span></div><div class="bands" role="group" aria-label="Radios"></div></div></div>`,
    );
    this.setup();
  }

  /** Copy the radios of the shown access point and place its clients on the rings. */
  private setup(): void {
    const ap = AP_DATA[this.apIndex];
    this.radios = ap.radios.map((radio) => ({ ...radio }));
    this.clients = [];
    this.radios.forEach((radio, radioIndex) => {
      for (let j = 0; j < radio.clients; j++) {
        this.clients.push({
          radio: radioIndex,
          angle: (j / radio.clients) * TAU + radioIndex * 0.7 + rand(-0.2, 0.2),
          rate: rand(1, 24) * (radioIndex === 2 ? 0.3 : 1),
          stream: new Stream(),
        });
      }
    });
  }

  protected override init(): void {
    this.$(".seg").addEventListener("click", (event) => {
      const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("button") : null;
      if (!button) return;
      this.apIndex = Number(button.dataset.k);
      for (const other of this.$$(".seg button")) other.setAttribute("aria-pressed", String(other === button));
      this.setup();
      this.paint();
      this.kick();
    });

    this.$(".bands").addEventListener("click", (event) => {
      const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>(".bd") : null;
      if (!button) return;
      this.selectedRadio = Number(button.dataset.b);
      this.paint();
      this.$(`.bd[data-b="${this.selectedRadio}"]`).focus({ preventScroll: true });
      this.kick();
      this.emit<ApBandDetail>("band", { band: this.radios[this.selectedRadio].band });
    });

    this.paint();

    this.every(1500, () => {
      const base = AP_DATA[this.apIndex].radios;
      this.radios.forEach((radio, index) => {
        radio.own = clamp(walk(radio.own, base[index].own, 0.12), 1, 90);
        radio.neighbours = clamp(walk(radio.neighbours, base[index].neighbours, 0.1), 0, 95 - radio.own);
      });
      for (const client of this.clients) client.rate = clamp(walk(client.rate, 8, 0.3), 0.2, 30);
      this.paintBars();
    });
  }

  private paint(): void {
    const ap = AP_DATA[this.apIndex];
    this.$(".nm").textContent = ap.name;
    this.$(".mo").textContent = `${ap.model} · ${this.clients.length} clients`;
    this.$(".bands").innerHTML = this.radios
      .map(
        (radio, index) =>
          `<button class="bd" type="button" data-b="${index}" aria-pressed="${index === this.selectedRadio}"><span><b>${radio.band}</b><br><small>Ch ${radio.channel} · ${radio.width} MHz · ${radio.power} dBm</small></span><span class="cl">${radio.clients} clients</span><span class="ut"><i class="o"></i><i class="n"></i></span><span class="lg"><span class="lo"></span><span class="ln"></span></span></button>`,
      )
      .join("");
    this.paintBars();
  }

  /** Update the airtime bars and labels without rebuilding the buttons. */
  private paintBars(): void {
    this.radios.forEach((radio, index) => {
      const button = `.bd[data-b="${index}"]`;
      const own = Math.round(radio.own);
      this.$(`${button} .o`).style.width = `${radio.own}%`;
      this.$(`${button} .n`).style.width = `${radio.neighbours}%`;
      this.$(`${button} .lo`).textContent = `${own}% this AP`;
      this.$(`${button} .ln`).textContent = `${Math.round(radio.neighbours)}% neighbours`;
      this.$(button).setAttribute(
        "aria-label",
        `${radio.band}, channel ${radio.channel}, ${radio.clients} clients, ${own}% airtime used by this access point`,
      );
    });
  }

  protected override frame(_t: number, dt: number): boolean {
    const canvas = this.$<FxCanvas>("canvas.fx");
    const g = canvas._g;
    if (!g) return false;
    const width = canvas._w ?? 0;
    const height = canvas._h ?? 0;
    const palette = this.P;
    const cx = width / 2;
    const cy = height / 2;
    g.clearRect(0, 0, width, height);
    RING_RADII.forEach((radius, index) => {
      const selected = index === this.selectedRadio;
      g.save();
      g.strokeStyle = rgba(selected ? palette.fg3 : palette.bd2, selected ? 0.9 : 0.8);
      g.lineWidth = 1;
      if (!selected) g.setLineDash([2, 4]);
      g.beginPath();
      g.arc(cx, cy, radius, 0, TAU);
      g.stroke();
      g.restore();
    });
    for (const client of this.clients) {
      const radius = RING_RADII[client.radio];
      const cos = Math.cos(client.angle);
      const sin = Math.sin(client.angle);
      const x = cx + cos * radius;
      const y = cy + sin * radius;
      const on = client.radio === this.selectedRadio;
      // traffic runs from the edge of the core to the client
      const path = samplePath([[cx + cos * 20, cy + sin * 20], [x, y]], 2);
      client.stream.step(dt, path, client.rate, client.rate * 0.3, 34, 0.55);
      client.stream.draw(g, palette, path, this.dpr, on ? 1 : 0.35, 0);
      g.save();
      g.fillStyle = rgba(on ? palette.fg : palette.fg4);
      g.strokeStyle = rgba(palette.bg);
      g.lineWidth = 2;
      g.beginPath();
      g.arc(x, y, on ? 4 : 3.2, 0, TAU);
      g.stroke();
      g.fill();
      g.restore();
    }
    return !reduced();
  }
}

define("ln-ap", LnAp);

declare global {
  interface HTMLElementTagNameMap {
    "ln-ap": LnAp;
  }
}

export { LnAp };
