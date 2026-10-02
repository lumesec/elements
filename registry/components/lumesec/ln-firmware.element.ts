/**
 * <ln-firmware> · Firmware rollout
 * LumeSec Elements · Network · https://elements.lumesec.ai/components/network/firmware
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./ln-firmware.tsx.
 *
 * Demo data: The six devices, versions and the rollout itself are simulated; nothing can be set. It cannot
 * show your own data yet; use it as a template and replace the invented data before it shows anything real.
 */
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
  type IconName,
} from "@/lib/lumesec/network";

/** Rollout progress reported by the `rollout` event. */
export type RolloutState = "started" | "done";

/** Detail of the `rollout` event. */
export interface RolloutDetail {
  state: RolloutState;
  /** Target firmware version, `"7.2.0"`. */
  version: string;
}

/** Events fired by `<ln-firmware>`. */
export interface LnFirmwareEventMap {
  /** Fires when the rollout starts and when every device runs the target version (`"7.2.0"`). */
  rollout: CustomEvent<RolloutDetail>;
}

/** Update state of one device. */
type UpdateState = "pending" | "dl" | "boot" | "done";

interface FirmwareDevice {
  name: string;
  iconName: IconName;
  /** Installed firmware version. */
  version: string;
  /** Index of the rollout ring the device belongs to. */
  ring: number;
}

interface UpdatingDevice extends FirmwareDevice {
  state: UpdateState;
  /** Download progress, 0 to 1. */
  progress: number;
}

const FW_TARGET = "7.2.0";

const FW_DEV: readonly FirmwareDevice[] = [
  { name: "Server Switch", iconName: "switch", version: "7.1.4", ring: 0 },
  { name: "Core Switch", iconName: "switch", version: "7.1.4", ring: 1 },
  { name: "AP Lobby", iconName: "ap", version: "7.1.9", ring: 1 },
  { name: "AP Office", iconName: "ap", version: "7.1.9", ring: 1 },
  { name: "Entry Camera", iconName: "camera", version: "7.0.2", ring: 2 },
  { name: "Edge Gateway", iconName: "gateway", version: "7.1.4", ring: 2 },
];

const RINGS = ["Canary", "Wave 1", "Wave 2"];

/** Download progress steps per ring. */
const DOWNLOAD_STEPS = 20;

/** Status cell markup for a device. */
function statusHtml(device: UpdatingDevice): string {
  switch (device.state) {
    case "pending":
      return "Waiting";
    case "dl":
      return `<span>Downloading ${Math.round(device.progress * 100)}%</span><span class="bar"><i style="width:${device.progress * 100}%"></i></span>`;
    case "boot":
      return "Rebooting";
    case "done":
      return "Up to date";
  }
}

/**
 * Staged firmware rollout: one canary, then two waves, each waiting for healthy telemetry before the next; Pause
 * holds between steps.
 */
class LnFirmware extends LnBase {
  private readonly devices: UpdatingDevice[] = FW_DEV.map((device) => ({ ...device, state: "pending", progress: 0 }));
  private readonly stream = new Stream();
  private running = false;
  private paused = false;

  constructor() {
    super(
      `
      :host { container-type: inline-size; }
      .card { padding: 14px; display: grid; gap: 12px; }
      .hd { justify-content: space-between; flex-wrap: wrap; }
      .lane { position: relative; height: 40px; display: grid; grid-template-columns: auto 1fr auto; align-items: center; }
      .lane canvas.fx { position: absolute; inset: 0; width: 100%; height: 100%; }
      .lane span.a, .lane span.b { position: relative; font-size: 11.5px; padding: 4px 8px; border: 1px solid var(--_bd); border-radius: 7px; background: var(--_bg); white-space: nowrap; }
      .lane span small { font-family: var(--_mono); color: var(--_fg3); margin-left: 4px; }
      .rg { display: grid; gap: 4px; }
      .rg > .eb { display: flex; justify-content: space-between; padding-top: 4px; }
      .r { display: grid; grid-template-columns: 22px minmax(0, 1fr) 110px minmax(70px, 120px); gap: 10px; align-items: center; padding: 6px 0; border-top: 1px solid var(--_bd3); font-size: 12px; }
      .r .ic { width: 16px; height: 16px; } .r b { font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .r .v { font-family: var(--_mono); font-size: 11px; color: var(--_fg3); font-variant-numeric: tabular-nums; white-space: nowrap; }
      .r .s { display: grid; gap: 3px; font-size: 11px; color: var(--_fg3); text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
      .r .s.ok { color: var(--_ok); }
      .ft { display: flex; justify-content: space-between; align-items: center; gap: 10px; font-size: 12px; color: var(--_fg3); flex-wrap: wrap; } .ft b { color: var(--_fg); font-weight: 600; }
      @container (max-width: 460px) { .r { grid-template-columns: 22px minmax(0, 1fr) 84px; } .r .v { display: none; } }
      `,
      `<div class="card"><div class="hd"><div><span class="eb">Firmware</span><div class="ti">Staged rollout · ${FW_TARGET}</div></div><div class="hd"><button class="btn" type="button" data-a="pause" disabled>Pause</button><button class="btn pri" type="button" data-a="go">${icon("play")}Start rollout</button></div></div>
        <div class="lane"><canvas class="fx" aria-hidden="true"></canvas><span class="a">Update server<small>signed</small></span><span></span><span class="b">Main site<small>${FW_DEV.length} devices</small></span></div>
        <div class="rgs"></div><div class="ft"><span class="msg" aria-live="polite">Each wave waits for 10 min of healthy telemetry before the next one starts.</span></div></div>`,
    );
  }

  protected override init(): void {
    this.$<HTMLButtonElement>('[data-a="go"]').addEventListener("click", () => void this.run());
    const pause = this.$<HTMLButtonElement>('[data-a="pause"]');
    pause.addEventListener("click", () => {
      this.paused = !this.paused;
      pause.textContent = this.paused ? "Resume" : "Pause";
      this.$(".msg").innerHTML = this.paused
        ? "<b>Rollout paused</b> · devices mid-update finish their current step"
        : "Rollout resumed";
    });
    this.paint();
  }

  /**
   * Starts the rollout and returns a promise that resolves when it finishes. Same as Start rollout; ignored while a
   * rollout runs.
   */
  async run(): Promise<void> {
    if (this.running) return;
    this.running = true;
    const start = this.$<HTMLButtonElement>('[data-a="go"]');
    const pause = this.$<HTMLButtonElement>('[data-a="pause"]');
    const message = this.$(".msg");
    start.disabled = true;
    pause.disabled = false;
    // waits `ms` (about 20 ms with reduced motion) and holds while paused
    const sleep = async (ms: number): Promise<void> => {
      const end = performance.now() + (reduced() ? 20 : ms);
      while (performance.now() < end || this.paused) await new Promise((resolve) => setTimeout(resolve, 60));
    };
    this.emit<RolloutDetail>("rollout", { state: "started", version: FW_TARGET });

    for (let ring = 0; ring < RINGS.length; ring++) {
      const members = this.devices.filter((device) => device.ring === ring);
      message.innerHTML = `<b>${RINGS[ring]}</b> · downloading to ${members.length} device${members.length > 1 ? "s" : ""}`;
      for (const device of members) {
        device.state = "dl";
        device.progress = 0;
      }
      this.kick();
      for (let step = 0; step <= DOWNLOAD_STEPS; step++) {
        // later devices in a ring download slightly slower
        members.forEach((device, j) => {
          device.progress = Math.min(1, (step / DOWNLOAD_STEPS) * (1 - j * 0.04) + 0.02);
        });
        this.paint();
        await sleep(90);
      }
      for (const device of members) device.state = "boot";
      this.paint();
      message.innerHTML = `<b>${RINGS[ring]}</b> · rebooting and checking health`;
      await sleep(1400);
      for (const device of members) {
        device.state = "done";
        device.version = FW_TARGET;
      }
      this.paint();
      if (ring < RINGS.length - 1) {
        message.innerHTML = `<b>${RINGS[ring]} healthy</b> · starting ${RINGS[ring + 1]}`;
        await sleep(900);
      }
    }

    message.innerHTML = `<b>All ${this.devices.length} devices on ${FW_TARGET}</b> · ${isoTime()}`;
    pause.disabled = true;
    start.disabled = false;
    this.running = false;
    this.emit<RolloutDetail>("rollout", { state: "done", version: FW_TARGET });
  }

  private paint(): void {
    this.$(".rgs").innerHTML = RINGS.map((ringName, ring) => {
      const members = this.devices.filter((device) => device.ring === ring);
      const done = members.filter((device) => device.state === "done").length;
      const rows = members
        .map((device) => {
          // no arrow once the device runs the target, also during a repeated rollout
          const upToDate = device.state === "done" || device.version === FW_TARGET;
          const version = `${device.version}${upToDate ? "" : ` → ${FW_TARGET}`}`;
          return `<div class="r"><span class="ic">${icon(device.iconName)}</span><b>${esc(device.name)}</b><span class="v">${version}</span><span class="s${device.state === "done" ? " ok" : ""}">${statusHtml(device)}</span></div>`;
        })
        .join("");
      return `<div class="rg"><span class="eb"><span>${ringName}</span><span>${done} / ${members.length}</span></span>${rows}</div>`;
    }).join("");
  }

  protected override frame(_t: number, dt: number): boolean {
    const canvas = this.$<FxCanvas>("canvas.fx");
    const g = canvas._g;
    if (!g) return false;
    const palette = this.P;
    const source = rel(this.$(".lane .a"), canvas);
    const target = rel(this.$(".lane .b"), canvas);
    const y = (canvas._h ?? 0) / 2;
    g.clearRect(0, 0, canvas._w ?? 0, canvas._h ?? 0);
    const path = samplePath([[source.r, y], [target.l, y]], 2);
    const downloading = this.devices.filter((device) => device.state === "dl").length;
    strokePath(g, path, palette.bd2, 1.25, downloading ? [] : [3, 4]);
    this.stream.step(dt, path, downloading * 90, downloading ? 1 : 0, 80, 1.1);
    this.stream.draw(g, palette, path, this.dpr, 1, 0);
    return (downloading > 0 || this.stream.ps.length > 0) && !reduced();
  }
}

define("ln-firmware", LnFirmware);

declare global {
  interface HTMLElementTagNameMap {
    "ln-firmware": LnFirmware;
  }
}

export { LnFirmware };
