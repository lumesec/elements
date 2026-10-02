"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/sv-health.element";
import type * as ElementModule from "@/components/lumesec/sv-health.element";

/** The `<sv-health>` element, with its properties and methods. */
export type SvHealthElement = ElementModule.SvHealth;

export interface SvHealthProps extends Omit<LumesecElementProps<SvHealthElement>, "onCheck"> {
  /** Fires when a Run check button is pressed. `service` is the display name, so both AIOP API rows report `AIOP API`. */
  onCheck?: (event: ElementModule.SvHealthEventMap["check"]) => void;
}

/**
 * Health checks · `<sv-health>` · LumeSec Elements, Service Map.
 * Health checks of demo services with probe, interval, latency and the last 30 results. New results slide in from the right.
 *
 * Demo data: The seven checks, their results and latencies are simulated, including random failures; nothing can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/service-map/health
 */
export function SvHealth({ onCheck, ...props }: SvHealthProps) {
  return useLumesecElement(
    "sv-health",
    props,
    {},
    { "check": onCheck },
  );
}
