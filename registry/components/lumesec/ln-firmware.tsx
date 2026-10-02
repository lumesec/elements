"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/ln-firmware.element";
import type * as ElementModule from "@/components/lumesec/ln-firmware.element";

/** The `<ln-firmware>` element, with its properties and methods. */
export type LnFirmwareElement = ElementModule.LnFirmware;

export interface LnFirmwareProps extends Omit<LumesecElementProps<LnFirmwareElement>, "onRollout"> {
  /** Fires when the rollout starts and when every device runs the target version (`"7.2.0"`). */
  onRollout?: (event: ElementModule.LnFirmwareEventMap["rollout"]) => void;
}

/**
 * Firmware rollout · `<ln-firmware>` · LumeSec Elements, Network.
 * Staged firmware rollout: one canary, then two waves, each waiting for healthy telemetry before the next; Pause holds between steps.
 *
 * Demo data: The six devices, versions and the rollout itself are simulated; nothing can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/network/firmware
 */
export function LnFirmware({ onRollout, ...props }: LnFirmwareProps) {
  return useLumesecElement(
    "ln-firmware",
    props,
    {},
    { "rollout": onRollout },
  );
}
