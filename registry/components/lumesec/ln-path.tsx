"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/ln-path.element";
import type * as ElementModule from "@/components/lumesec/ln-path.element";

/** The `<ln-path>` element, with its properties and methods. */
export type LnPathElement = ElementModule.LnPath;

export interface LnPathProps extends Omit<LumesecElementProps<LnPathElement>, "onTrace"> {
  /** Fires when a trace finishes. `hops` is the number of hops (6 in the demo). */
  onTrace?: (event: ElementModule.LnPathEventMap["trace"]) => void;
}

/**
 * Path · `<ln-path>` · LumeSec Elements, Network.
 * Traceroute from the site to a destination, hop by hop, with the latency added at each hop; it traces on load and again on request.
 * @see https://elements.lumesec.ai/components/network/path
 */
export function LnPath({ onTrace, ...props }: LnPathProps) {
  return useLumesecElement(
    "ln-path",
    props,
    {  },
    { "trace": onTrace },
  );
}
