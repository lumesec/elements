"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/ln-ping.element";
import type * as ElementModule from "@/components/lumesec/ln-ping.element";

/** The `<ln-ping>` element, with its properties and methods. */
export type LnPingElement = ElementModule.LnPing;

export interface LnPingProps extends Omit<LumesecElementProps<LnPingElement>, never> {

}

/**
 * Ping monitor · `<ln-ping>` · LumeSec Elements, Network.
 * Continuous latency probes to a chosen target with a 60-probe chart, average, p95, jitter and loss; lost probes show as red marks.
 * @see https://elements.lumesec.ai/components/network/ping
 */
export function LnPing({ ...props }: LnPingProps) {
  return useLumesecElement(
    "ln-ping",
    props,
    {  },
    {  },
  );
}
