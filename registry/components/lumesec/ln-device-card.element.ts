/**
 * <ln-device-card> · Device card
 * LumeSec Elements · Network · https://elements.lumesec.ai/components/network/device-card
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./ln-device-card.tsx.
 *
 * Demo data: The device comes from the shared demo network and its rates, CPU and memory are simulated; only
 * `device` picks which demo record is shown. It cannot show your own data yet; use it as a template and
 * replace the invented data before it shows anything real.
 */
import {
  LnBase,
  NET,
  Series,
  Stream,
  clamp,
  define,
  dev,
  esc,
  fmtDur,
  fmtRate,
  icon,
  rand,
  reduced,
  rgba,
  samplePath,
  sparkPath,
  statusColor,
  statusLabel,
  walk,
  type DeviceStatus,
  type FxCanvas,
  type NetDevice,
  type SampledPath,
} from "@/lib/lumesec/network";

/** Ids of the devices in the built-in demo network. */
const DEVICE_IDS = ["wan1", "wan2", "gw", "core", "srv", "aiop1", "aiop2", "gpu", "nas", "ap1", "ap2", "ap3", "cam"] as const;

/** Id of a device in the built-in demo network. */
export type LnDeviceCardDevice = (typeof DEVICE_IDS)[number];

/** Events fired by `<ln-device-card>`. `device` is the id of the device the card shows. */
export interface LnDeviceCardEventMap {
  /** Locate was pressed. The card also flashes a ring twice. */
  locate: CustomEvent<{ device: string }>;
  /** Open was pressed. The card does not navigate on its own. */
  open: CustomEvent<{ device: string }>;
  /** A restart began. Restart only acts while the device is online. */
  restart: CustomEvent<{ device: string }>;
  /** The restart completed, about 2.8 s later, and uptime starts again from zero. */
  restarted: CustomEvent<{ device: string }>;
}

/** Download and upload rate in Mb/s. */
type Rates = [down: number, up: number];

/** Typical rates per device; the live values drift around them. */
const BASE_RATES: Partial<Record<string, Rates>> = {
  gw: [420, 64],
  core: [380, 70],
  srv: [210, 160],
  aiop1: [140, 90],
  aiop2: [120, 80],
  gpu: [620, 540],
  nas: [60, 310],
  ap1: [45, 8],
  ap2: [120, 22],
  cam: [2, 18],
};

const DEFAULT_RATES: Rates = [50, 10];

/** Labels at both ends of the uplink wire: the uplink port on the right, the peer device on the left. */
const UPLINKS: Partial<Record<string, [port: string, peer: string]>> = {
  gw: ["WAN 1", "Core Switch"],
  core: ["Port 25", "Edge Gateway"],
  srv: ["Port 1", "Core Switch"],
};

const DEFAULT_UPLINK: [port: string, peer: string] = ["Uplink", "Core Switch"];

/** Samples in the rate sparkline, one per second. */
const HISTORY_LENGTH = 48;

/** True for a measured value; the internet uplink records carry no hardware metrics. */
const isMetric = (value: number | undefined): value is number => value !== undefined && Number.isFinite(value);

/** The sampled uplink wire and the canvas width it was sampled for. */
interface WirePath extends SampledPath {
  width: number;
}

/**
 * Card for one network device with live rates on its uplink, a rate sparkline, CPU and memory, and a Restart
 * that shows its progress.
 */
class LnDeviceCard extends LnBase {
  private readonly stream = new Stream();
  /** Current download and upload rate in Mb/s. */
  private rates: Rates = [0, 0];
  /** Rates the live values drift around. Set in `init()`. */
  private baseRates: Rates = DEFAULT_RATES;
  /** A copy of the demo record, so restarts and uptime stay local to this card. Set in `init()`. */
  private record: NetDevice = { ...dev("gw") };
  private downHistory = new Series(HISTORY_LENGTH, () => 0);
  private upHistory = new Series(HISTORY_LENGTH, () => 0);
  private wirePath: WirePath | null = null;

  constructor() {
    super(`
      .card { padding: 14px; display: grid; gap: 14px; }
      .top { display: flex; gap: 12px; align-items: center; }
      .ibx { width: 44px; height: 44px; border-radius: 11px; background: var(--_sunk); display: grid; place-items: center; color: var(--_fg2); flex: none; }
      .ibx svg { width: 24px; height: 24px; }
      .nm { min-width: 0; flex: 1; display: grid; gap: 2px; }
      .nm b { font-size: 15px; font-weight: 600; letter-spacing: -.01em; }
      .up { position: relative; height: 34px; border-radius: 9px; background: var(--_sunk); }
      .up canvas.fx { position: absolute; inset: 0; width: 100%; height: 100%; }
      .up span { position: absolute; top: 50%; transform: translateY(-50%); font-size: 10.5px; color: var(--_fg3); background: var(--_sunk); padding: 0 4px; font-family: var(--_mono); }
      .up .l { left: 8px; } .up .r { right: 8px; }
      .rates { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
      .rates div { display: grid; gap: 1px; }
      .rates small { font-size: 11px; color: var(--_fg3); }
      .rates b { font-family: var(--_mono); font-size: 16px; font-weight: 500; font-variant-numeric: tabular-nums; }
      .spk { width: 100%; height: 40px; display: block; }
      .spk .d { fill: none; stroke: var(--_e4); stroke-width: 1.5; } .spk .a { fill: color-mix(in srgb, var(--_e4) 12%, transparent); } .spk .u { fill: none; stroke: var(--_fg3); stroke-width: 1.2; stroke-dasharray: 3 3; }
      dl { display: grid; grid-template-columns: auto 1fr; gap: 6px 12px; margin: 0; font-size: 12px; }
      dt { color: var(--_fg3); } dd { margin: 0; text-align: right; font-family: var(--_mono); font-size: 11.5px; font-variant-numeric: tabular-nums; }
      .ms { display: grid; gap: 8px; }
      .ms label { display: grid; grid-template-columns: 56px 1fr 38px; gap: 8px; align-items: center; font-size: 12px; color: var(--_fg3); }
      .ms span { text-align: right; font-family: var(--_mono); font-size: 11px; color: var(--_fg2); font-variant-numeric: tabular-nums; }
      .acts { display: flex; gap: 6px; flex-wrap: wrap; border-top: 1px solid var(--_bd); padding-top: 12px; }
      .prog { height: 3px; border-radius: 2px; background: var(--_sunk); overflow: hidden; }
      .prog i { display: block; height: 100%; width: 0; background: var(--_fg); transition: width .3s linear; }
      `, `<div class="card"><div class="top"><span class="ibx"></span><div class="nm"><b></b><span class="sub"></span></div><span class="pill st"></span></div>
        <div class="up"><canvas class="fx" aria-hidden="true"></canvas><span class="l"></span><span class="r"></span></div>
        <div class="rates"><div><small>Download</small><b class="rd num"></b></div><div><small>Upload</small><b class="ru num"></b></div></div>
        <svg class="spk" viewBox="0 0 300 40" preserveAspectRatio="none" aria-hidden="true"><path class="a"/><path class="d"/><path class="u"/></svg>
        <dl></dl><div class="ms"></div><div class="prog" hidden><i></i></div>
        <div class="acts"><button class="btn" type="button" data-a="locate">Locate</button><button class="btn" type="button" data-a="restart">Restart</button><button class="btn" type="button" data-a="open" style="margin-left:auto">Open</button></div></div>`);
  }

  /**
   * Id of a device in the built-in demo network: `wan1`, `wan2`, `gw`, `core`, `srv`, `aiop1`, `aiop2`, `gpu`,
   * `nas`, `ap1`, `ap2`, `ap3` or `cam`. Unknown ids fall back to `gw`. Read once when the element connects;
   * later changes are ignored.
   */
  get device(): LnDeviceCardDevice {
    const value = this.getAttribute("device");
    return DEVICE_IDS.find((id) => id === value) ?? "gw";
  }

  set device(value: LnDeviceCardDevice) {
    this.setAttribute("device", value);
  }

  protected override init(): void {
    const record = { ...dev(this.device) };
    this.record = record;
    this.baseRates = BASE_RATES[record.id] ?? DEFAULT_RATES;
    this.rates = [...this.baseRates];
    this.downHistory = new Series(HISTORY_LENGTH, () => this.baseRates[0] * rand(0.8, 1.2));
    this.upHistory = new Series(HISTORY_LENGTH, () => this.baseRates[1] * rand(0.8, 1.2));
    this.$(".ibx").innerHTML = icon(record.type);
    this.$(".nm b").textContent = record.name;
    this.$(".sub").textContent = `${record.model} · ${NET.site}`;
    const [port, peer] = UPLINKS[record.id] ?? DEFAULT_UPLINK;
    this.$(".up .l").textContent = peer;
    this.$(".up .r").textContent = port;
    this.renderStatus(record.status);
    this.paint();
    for (const button of this.$$<HTMLButtonElement>(".acts .btn")) {
      button.addEventListener("click", () => this.act(button.dataset.a));
    }
    this.every(1000, () => this.sample());
  }

  /** One live sample per second: rates drift while online and drop to zero otherwise. */
  private sample(): void {
    const record = this.record;
    if (record.status === "ok") {
      this.rates = [walk(this.rates[0], this.baseRates[0]), walk(this.rates[1], this.baseRates[1])];
      if (record.uptime !== undefined) record.uptime += 1;
    } else {
      this.rates = [0, 0];
    }
    this.downHistory.push(this.rates[0]);
    this.upHistory.push(this.rates[1]);
    this.paint();
  }

  private renderStatus(status: DeviceStatus): void {
    const pill = this.$(".st");
    pill.style.setProperty("--c", statusColor(status));
    pill.innerHTML = `<i class="dot${status === "ok" ? " live" : ""}" style="--c:${statusColor(status)}"></i>${statusLabel(status)}`;
  }

  private paint(): void {
    const record = this.record;
    this.$(".rd").textContent = fmtRate(this.rates[0]);
    this.$(".ru").textContent = fmtRate(this.rates[1]);
    const max = Math.max(this.downHistory.max, this.upHistory.max, 1) * 1.2;
    const downPath = sparkPath(this.downHistory.v, 300, 40, max, 2);
    this.$<SVGPathElement>(".spk .d").setAttribute("d", downPath);
    this.$<SVGPathElement>(".spk .a").setAttribute("d", `${downPath} L300,40 L0,40 Z`);
    this.$<SVGPathElement>(".spk .u").setAttribute("d", sparkPath(this.upHistory.v, 300, 40, max, 2));

    const online = record.status === "ok";
    const details: Array<[label: string, value: string | undefined]> = [
      ["IP address", record.ip],
      ["MAC", record.mac],
      ["Firmware", record.fw],
      ["Uptime", online && isMetric(record.uptime) ? fmtDur(record.uptime) : "—"],
    ];
    this.$("dl").innerHTML = details.map(([label, value]) => `<dt>${label}</dt><dd>${esc(value || "—")}</dd>`).join("");

    const { cpu, mem } = record;
    const hasCpu = isMetric(cpu);
    const hasMem = isMetric(mem);
    // CPU jitters a little around the record's value so the bar looks live
    const cpuLoad = online && hasCpu ? clamp(cpu + rand(-4, 4), 1, 99) : 0;
    const memLoad = online && hasMem ? mem : 0;
    this.$(".ms").innerHTML =
      `<label>CPU<div class="bar"><i style="width:${cpuLoad}%"></i></div><span>${hasCpu ? `${Math.round(cpuLoad)}%` : "—"}</span></label>` +
      `<label>Memory<div class="bar"><i style="width:${memLoad}%"></i></div><span>${hasMem ? `${memLoad}%` : "—"}</span></label>`;
  }

  /** Runs an action-row button: `locate`, `open` or `restart` (its `data-a`). */
  private act(action: string | undefined): void {
    const device = this.record.id;
    if (action === "locate") {
      this.animate(
        [{ boxShadow: "0 0 0 0 color-mix(in srgb, currentColor 40%, transparent)" }, { boxShadow: "0 0 0 12px transparent" }],
        { duration: 700, iterations: 2 },
      );
      this.emit<{ device: string }>("locate", { device });
    }
    if (action === "open") this.emit<{ device: string }>("open", { device });
    if (action === "restart" && this.record.status === "ok") this.restart();
  }

  /** Shows Updating with a progress bar for ten steps, then comes back online with uptime reset. */
  private restart(): void {
    const record = this.record;
    record.status = "updating";
    this.renderStatus("updating");
    const progress = this.$(".prog");
    const bar = this.$(".prog i");
    const button = this.$<HTMLButtonElement>('[data-a="restart"]');
    progress.hidden = false;
    bar.style.width = "0";
    button.disabled = true;
    let step = 0;
    const timer = window.setInterval(
      () => {
        step += 1;
        bar.style.width = `${step * 10}%`;
        if (step < 10) return;
        window.clearInterval(timer);
        progress.hidden = true;
        record.status = "ok";
        record.uptime = 1;
        this.renderStatus("ok");
        button.disabled = false;
        this.emit<{ device: string }>("restarted", { device: record.id });
      },
      reduced() ? 30 : 280,
    );
    this.emit<{ device: string }>("restart", { device: record.id });
  }

  protected override frame(_t: number, dt: number): boolean {
    const canvas = this.$<FxCanvas>("canvas.fx");
    const ctx = canvas._g;
    if (!ctx) return false;
    const palette = this.P;
    const width = canvas._w ?? 0;
    const height = canvas._h ?? 0;
    const y = height / 2;
    const left = this.$(".up .l").offsetWidth + 14;
    const right = this.$(".up .r").offsetWidth + 14;
    const path =
      this.wirePath?.width === width
        ? this.wirePath
        : (this.wirePath = { ...samplePath([[left, y], [width - right, y]], 2), width });
    ctx.clearRect(0, 0, width, height);
    ctx.strokeStyle = rgba(palette.bd2);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(width - right, y);
    ctx.stroke();
    this.stream.step(dt, path, this.rates[1], this.rates[0], 60);
    this.stream.draw(ctx, palette, path, this.dpr, 1, 2.6);
    return !reduced() && this.record.status === "ok";
  }
}

define("ln-device-card", LnDeviceCard);

declare global {
  interface HTMLElementTagNameMap {
    "ln-device-card": LnDeviceCard;
  }
}

export { LnDeviceCard };
