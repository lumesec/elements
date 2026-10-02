"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/ln-throughput.element";
import type * as ElementModule from "@/components/lumesec/ln-throughput.element";

/** The `<ln-throughput>` element, with its properties and methods. */
export type LnThroughputElement = ElementModule.LnThroughput;

export interface LnThroughputProps extends Omit<LumesecElementProps<LnThroughputElement>, "data"> {
  /** Your samples, oldest first: `{ down, up, time? }` records with rates in Mbit/s and `time` as an ISO string or epoch ms. Observed: changing it redraws the chart. Without it the chart shows demo traffic. */
  data?: readonly ElementModule.LnThroughputDatum[];
}

/**
 * Throughput · `<ln-throughput>` · LumeSec Elements, Network.
 * Download and upload chart for the last minute, hour or day, with a live head on the newest sample and exact values on hover.
 *
 * Data: Pass your samples as `data` and call `push()` for live updates; without it the chart shows invented demo traffic.
 * @see https://elements.lumesec.ai/components/network/throughput
 */
export function LnThroughput({ data, ...props }: LnThroughputProps) {
  return useLumesecElement(
    "ln-throughput",
    props,
    { "data": data },
    {},
  );
}
