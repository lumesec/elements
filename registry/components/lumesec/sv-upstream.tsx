"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/sv-upstream.element";
import type * as ElementModule from "@/components/lumesec/sv-upstream.element";

/** The `<sv-upstream>` element, with its properties and methods. */
export type SvUpstreamElement = ElementModule.SvUpstream;

export interface SvUpstreamProps extends Omit<LumesecElementProps<SvUpstreamElement>, "onChange"> {
  /** Fires when the method changes (`Round robin`, `Least connections` or `IP hash`), when a weight slider is released, or when a backend is drained or enabled. `backend` is `api-1`, `api-2` or `api-3`. */
  onChange?: (event: ElementModule.SvUpstreamEventMap["change"]) => void;
}

/**
 * Upstream pool · `<sv-upstream>` · LumeSec Elements, Service Map.
 * Backends behind the demo api.lumesec.local route with weights, open connections and balancing method. Draining lets connections finish.
 *
 * Demo data: The route, its backends and weights are hard-coded and open connections are simulated; nothing can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/service-map/upstream
 */
export function SvUpstream({ onChange, ...props }: SvUpstreamProps) {
  return useLumesecElement(
    "sv-upstream",
    props,
    {},
    { "change": onChange },
  );
}
