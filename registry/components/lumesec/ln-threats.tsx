"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/ln-threats.element";
import type * as ElementModule from "@/components/lumesec/ln-threats.element";

/** The `<ln-threats>` element, with its properties and methods. */
export type LnThreatsElement = ElementModule.LnThreats;

export interface LnThreatsProps extends Omit<LumesecElementProps<LnThreatsElement>, "onMode"> {
  /** Fires when the mode changes: Detect only, Block high or Block all. */
  onMode?: (event: ElementModule.LnThreatsEventMap["mode"]) => void;
}

/**
 * Intrusion prevention · `<ln-threats>` · LumeSec Elements, Network.
 * Intrusion detections at the gateway by source; depending on the mode, attempts stop at the shield or are logged and let through.
 *
 * Demo data: The attack sources and detections are invented and simulated; nothing can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/network/threats
 */
export function LnThreats({ onMode, ...props }: LnThreatsProps) {
  return useLumesecElement(
    "ln-threats",
    props,
    {},
    { "mode": onMode },
  );
}
