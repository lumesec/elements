"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/ln-device-card.element";
import type * as ElementModule from "@/components/lumesec/ln-device-card.element";

/** The `<ln-device-card>` element, with its properties and methods. */
export type LnDeviceCardElement = ElementModule.LnDeviceCard;

export interface LnDeviceCardProps extends Omit<LumesecElementProps<LnDeviceCardElement>, "device" | "onLocate" | "onOpen" | "onRestart" | "onRestarted"> {
  /** Id of a device in the built-in demo network: `wan1`, `wan2`, `gw`, `core`, `srv`, `aiop1`, `aiop2`, `gpu`, `nas`, `ap1`, `ap2`, `ap3` or `cam`. Unknown ids fall back to `gw`. Read once when the element connects; later changes are ignored. Default: `gw`. */
  device?: string;
  /** Fires when Locate is pressed. The card also flashes a ring twice. */
  onLocate?: (event: ElementModule.LnDeviceCardEventMap["locate"]) => void;
  /** Fires when Open is pressed. The card does not navigate on its own. */
  onOpen?: (event: ElementModule.LnDeviceCardEventMap["open"]) => void;
  /** Fires when a restart begins. Restart only acts while the device is online. */
  onRestart?: (event: ElementModule.LnDeviceCardEventMap["restart"]) => void;
  /** Fires when the restart completes, about 2.8 s later, and uptime starts again from zero. */
  onRestarted?: (event: ElementModule.LnDeviceCardEventMap["restarted"]) => void;
}

/**
 * Device card · `<ln-device-card>` · LumeSec Elements, Network.
 * Card for one network device with live rates on its uplink, a rate sparkline, CPU and memory, and a Restart that shows its progress.
 *
 * Demo data: The device comes from the shared demo network and its rates, CPU and memory are simulated; only `device` picks which demo record is shown. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/network/device-card
 */
export function LnDeviceCard({ device, onLocate, onOpen, onRestart, onRestarted, ...props }: LnDeviceCardProps) {
  return useLumesecElement(
    "ln-device-card",
    props,
    { "device": device },
    { "locate": onLocate, "open": onOpen, "restart": onRestart, "restarted": onRestarted },
  );
}
