/**
 * <ln-adopt> · Adoption
 * LumeSec Elements · Network · https://elements.lumesec.ai/components/network/adopt
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./ln-adopt.tsx.
 *
 * Demo data: The three discovered devices are invented and adoption is simulated; nothing can be set. It
 * cannot show your own data yet; use it as a template and replace the invented data before it shows anything
 * real.
 */
import {
  LnBase,
  Stream,
  define,
  esc,
  icon,
  isoTime,
  reduced,
  rgba,
  samplePath,
  type FxCanvas,
  type IconName,
} from "@/lib/lumesec/network";

/** Adoption progress reported by the `adopt` event. */
export type AdoptState = "started" | "online";

/** Detail of the `adopt` event. */
export interface AdoptDetail {
  /** MAC address of the device. */
  mac: string;
  state: AdoptState;
  /** The device's new name; set when `state` is `online`. */
  name?: string;
}

/** Events fired by `<ln-adopt>`. */
export interface LnAdoptEventMap {
  /**
   * Fires with `state: "started"` when adoption begins, and with `state: "online"` and the new `name` when it
   * finishes about 4.8 s later.
   */
  adopt: CustomEvent<AdoptDetail>;
}

interface PendingDevice {
  model: string;
  iconName: IconName;
  mac: string;
  ip: string;
  /** Firmware version before adoption. */
  firmware: string;
  /** Name the device gets from the site configuration. */
  name: string;
}

interface AdoptingDevice extends PendingDevice {
  /** Current adoption step; -1 while waiting. */
  step: number;
  stream: Stream;
  ignored: boolean;
}

const PENDING: readonly PendingDevice[] = [
  {
    model: "SW-8 PoE",
    iconName: "switch",
    mac: "d8:3a:91:04:7e:21",
    ip: "10.0.0.87",
    firmware: "7.0.9",
    name: "Lab Switch",
  },
  {
    model: "AP-7 · Wi-Fi 7",
    iconName: "ap",
    mac: "d8:3a:91:10:aa:14",
    ip: "10.0.0.91",
    firmware: "7.9.8",
    name: "AP Meeting",
  },
  {
    model: "CAM-4K",
    iconName: "camera",
    mac: "d8:3a:91:20:cc:42",
    ip: "10.0.0.93",
    firmware: "4.6",
    name: "Loading Bay Camera",
  },
];

const ADOPT_STEPS = ["Connect", "Verify identity", "Configure", "Firmware", "Online"];

/** Time spent on each step in ms. */
const STEP_MS = [700, 900, 1400, 1800, 0];

/** Index of the last step. */
const ONLINE = ADOPT_STEPS.length - 1;

/** The Firmware step. */
const FIRMWARE_STEP = 3;

/** Downstream rate in Mb/s while a step runs: a trickle, then configuration, then the firmware image. */
const STEP_DOWN = [3, 3, 40, 260];

/** Downstream and upstream rate on a device's lane for an adoption step (-1 while waiting). */
function laneRates(step: number): [down: number, up: number] {
  if (step < 0) return [0, 0];
  if (step === ONLINE) return [2, 1];
  return [STEP_DOWN[step], 2];
}

/** Class of a progress segment for a device at `step`. */
function segmentClass(segment: number, step: number): string {
  if (segment < step) return "ok";
  if (segment === step) return step === ONLINE ? "fin" : "on";
  return "";
}

/**
 * Devices waiting for adoption; each runs identity check, configuration and firmware while its lane shows data
 * flowing to the device.
 */
class LnAdopt extends LnBase {
  private readonly devices: AdoptingDevice[] = PENDING.map((device) => ({
    ...device,
    step: -1,
    stream: new Stream(),
    ignored: false,
  }));

  constructor() {
    super(
      `
      :host { container-type: inline-size; }
      .card { padding: 14px; display: grid; gap: 12px; }
      .hd { justify-content: space-between; flex-wrap: wrap; }
      .list { display: grid; gap: 8px; }
      .d { position: relative; display: grid; grid-template-columns: 34px minmax(0, 1.3fr) minmax(70px, 1fr) auto; gap: 4px 12px; align-items: center; padding: 10px; border: 1px solid var(--_bd); border-radius: 10px; background: var(--_bg); transition: border-color .3s, opacity .3s; }
      .d.done { border-color: color-mix(in srgb, var(--_ok) 40%, var(--_bd)); }
      .d.ign { opacity: .45; }
      .ibx { width: 34px; height: 34px; border-radius: 9px; background: var(--_sunk); display: grid; place-items: center; color: var(--_fg2); } .ibx svg { width: 18px; height: 18px; }
      .d b { font-size: 12.5px; font-weight: 600; display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .d small { font-family: var(--_mono); font-size: 10.5px; color: var(--_fg3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: block; }
      .ln { height: 22px; width: 100%; }
      .acts { display: flex; gap: 6px; }
      .prg { grid-column: 2 / -1; display: grid; grid-template-columns: repeat(${ADOPT_STEPS.length}, 1fr); gap: 4px; }
      .prg span { display: grid; gap: 4px; font-size: 10.5px; color: var(--_fg4); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .prg span::before { content: ''; height: 3px; border-radius: 2px; background: var(--_sunk); transition: background-color .3s; }
      .prg span.on { color: var(--_fg); } .prg span.on::before { background: var(--_fg2); }
      .prg span.ok { color: var(--_fg3); } .prg span.ok::before { background: var(--_fg3); }
      .prg span.fin { color: var(--_ok); } .prg span.fin::before { background: var(--_ok); }
      .gw { font-size: 11.5px; color: var(--_fg3); display: flex; align-items: center; gap: 6px; } .gw svg { width: 14px; height: 14px; }
      /* narrow: the link line goes and the buttons move under the device details */
      @container (max-width: 480px) { .d { grid-template-columns: 34px minmax(0, 1fr); } .d canvas.ln { display: none; } .acts { grid-column: 2; } .prg span { font-size: 0; } }
      `,
      `<div class="card"><div class="hd"><div><span class="eb">Devices</span><div class="ti">Ready to adopt</div></div><button class="btn pri" type="button" data-a="all">Adopt all</button></div>
        <div class="gw">${icon("gateway")}Discovered by Edge Gateway on VLAN 1 · new devices get the site configuration</div>
        <div class="list"></div><div class="sr" aria-live="polite"></div></div>`,
    );
  }

  protected override init(): void {
    const list = this.$(".list");
    const steps = ADOPT_STEPS.map((step) => `<span>${step}</span>`).join("");
    list.innerHTML = this.devices
      .map(
        (device, index) =>
          `<div class="d" data-k="${index}"><span class="ibx">${icon(device.iconName)}</span><span><b class="nm">${esc(device.model)}</b><small class="mt">${device.mac} · ${device.ip}</small></span><canvas class="fx ln" aria-hidden="true"></canvas><span class="acts"><button class="btn" type="button" data-a="ign">Ignore</button><button class="btn" type="button" data-a="go">Adopt</button></span><div class="prg" hidden>${steps}</div></div>`,
      )
      .join("");

    list.addEventListener("click", (event) => {
      const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("[data-a]") : null;
      const card = button?.closest<HTMLElement>(".d");
      if (!button || !card) return;
      const index = Number(card.dataset.k);
      if (button.dataset.a === "go") void this.adopt(index);
      else this.ignore(index);
    });

    this.$<HTMLButtonElement>('[data-a="all"]').addEventListener("click", () => {
      // stagger the starts by 400 ms
      this.devices.forEach((device, index) => {
        if (device.step < 0 && !device.ignored) setTimeout(() => void this.adopt(index), index * 400);
      });
    });

    // the lane canvases were added after the first sizing
    this.sizeCanvases();
  }

  private ignore(index: number): void {
    const device = this.devices[index];
    const card = `.d[data-k="${index}"]`;
    device.ignored = !device.ignored;
    this.$(card).classList.toggle("ign", device.ignored);
    this.$(`${card} [data-a="ign"]`).textContent = device.ignored ? "Restore" : "Ignore";
    this.$<HTMLButtonElement>(`${card} [data-a="go"]`).disabled = device.ignored;
  }

  /** Run the adoption steps for one device; ignored devices and devices already adopting are skipped. */
  private async adopt(index: number): Promise<void> {
    const device = this.devices[index];
    if (device.step >= 0 || device.ignored) return;
    const card = `.d[data-k="${index}"]`;
    const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, reduced() ? 20 : ms));
    const meta = this.$(`${card} .mt`);
    const segments = this.$$(`${card} .prg span`);
    this.$(`${card} .acts`).hidden = true;
    this.$(`${card} .prg`).hidden = false;
    this.emit<AdoptDetail>("adopt", { mac: device.mac, state: "started" });

    for (let step = 0; step < ADOPT_STEPS.length; step++) {
      device.step = step;
      this.kick();
      segments.forEach((segment, j) => {
        segment.className = segmentClass(j, step);
      });
      meta.textContent =
        step === FIRMWARE_STEP
          ? `${device.mac} · firmware ${device.firmware} → 7.2.0`
          : `${device.mac} · ${device.ip}`;
      await sleep(STEP_MS[step]);
    }

    for (const segment of segments) segment.className = "fin";
    this.$(card).classList.add("done");
    this.$(`${card} .nm`).textContent = device.name;
    meta.textContent = `${device.mac} · ${device.ip.replace("10.0.0.", "10.0.10.")} · adopted ${isoTime()}`;
    this.$(".sr").textContent = `${device.name} adopted`;
    this.emit<AdoptDetail>("adopt", { mac: device.mac, state: "online", name: device.name });
  }

  protected override frame(_t: number, dt: number): boolean {
    const palette = this.P;
    let busy = false;
    this.devices.forEach((device, index) => {
      const canvas = this.root.querySelector<FxCanvas>(`.d[data-k="${index}"] canvas.ln`);
      const g = canvas?._g;
      // the lanes are hidden in narrow layouts
      if (!canvas || !g || !canvas.offsetParent) return;
      const width = canvas._w ?? 0;
      const height = canvas._h ?? 0;
      g.clearRect(0, 0, width, height);
      const y = height / 2;
      const path = samplePath([[2, y], [width - 2, y]], 2);
      const adopting = device.step >= 0 && device.step < ONLINE;
      g.save();
      g.strokeStyle = rgba(palette.bd2);
      g.lineWidth = 1.25;
      if (device.step < 0) g.setLineDash([3, 4]);
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(width, y);
      g.stroke();
      g.restore();
      // configuration and firmware flow toward the device while it is being adopted
      const [down, up] = laneRates(device.step);
      device.stream.step(dt, path, down, up, 56, 1);
      device.stream.draw(g, palette, path, this.dpr, 1, 1.8);
      if (device.stream.ps.length || adopting || device.step === ONLINE) busy = true;
    });
    return busy && !reduced();
  }
}

define("ln-adopt", LnAdopt);

declare global {
  interface HTMLElementTagNameMap {
    "ln-adopt": LnAdopt;
  }
}

export { LnAdopt };
