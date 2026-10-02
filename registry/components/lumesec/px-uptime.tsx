"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/px-uptime.element";
import type * as ElementModule from "@/components/lumesec/px-uptime.element";

/** The `<px-uptime>` element, with its properties and methods. */
export type PxUptimeElement = ElementModule.Uptime;

export interface PxUptimeProps extends Omit<LumesecElementProps<PxUptimeElement>, never> {

}

/**
 * Uptime history · `<px-uptime>` · LumeSec Elements, Pixel Lab.
 * Ninety days of uptime per service as pixel columns swept in on load; hovering a day lifts that column across all services.
 * @see https://elements.lumesec.ai/components/pixel-lab/uptime
 */
export function PxUptime({ ...props }: PxUptimeProps) {
  return useLumesecElement(
    "px-uptime",
    props,
    {  },
    {  },
  );
}
