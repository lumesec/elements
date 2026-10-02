"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/ln-throughput.element";
import type * as ElementModule from "@/components/lumesec/ln-throughput.element";

/** The `<ln-throughput>` element, with its properties and methods. */
export type LnThroughputElement = ElementModule.LnThroughput;

export interface LnThroughputProps extends Omit<LumesecElementProps<LnThroughputElement>, never> {

}

/**
 * Throughput · `<ln-throughput>` · LumeSec Elements, Network.
 * Download and upload chart for the last minute, hour or day, with a live head on the newest sample and exact values on hover.
 * @see https://elements.lumesec.ai/components/network/throughput
 */
export function LnThroughput({ ...props }: LnThroughputProps) {
  return useLumesecElement(
    "ln-throughput",
    props,
    {  },
    {  },
  );
}
