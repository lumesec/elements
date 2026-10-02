"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/ln-ping.element";
import type * as ElementModule from "@/components/lumesec/ln-ping.element";

/** The `<ln-ping>` element, with its properties and methods. */
export type LnPingElement = ElementModule.LnPing;

export type LnPingProps = LumesecElementProps<LnPingElement>;

/**
 * Ping monitor · `<ln-ping>` · LumeSec Elements, Network.
 * Continuous latency probes to a chosen target with a 60-probe chart, average, p95, jitter and loss; lost probes show as red marks.
 *
 * Demo data: The targets and every probe result are simulated; nothing can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/network/ping
 */
export function LnPing({ ...props }: LnPingProps) {
  return useLumesecElement(
    "ln-ping",
    props,
    {},
    {},
  );
}
