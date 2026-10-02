"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/sv-deps.element";
import type * as ElementModule from "@/components/lumesec/sv-deps.element";

/** The `<sv-deps>` element, with its properties and methods. */
export type SvDepsElement = ElementModule.SvDeps;

export interface SvDepsProps extends Omit<LumesecElementProps<SvDepsElement>, "svc" | "onSelect"> {
  /** Id of the service to centre, for example `pgb` or `api-1`. Exporters and the Internet clients are not in the menu; an id that is not in the menu falls back to the first entry (Reverse proxy on edge-01). Read once on first connect. Default: `pgb`. */
  svc?: string;
  /** Fires when a consumer or dependency is clicked; that service moves to the centre. `service` is its id. The Internet clients node is not in the menu, so clicking it centres the first entry (Reverse proxy). Choosing from the menu does not fire it. */
  onSelect?: (event: ElementModule.SvDepsEventMap["select"]) => void;
}

/**
 * Dependencies · `<sv-deps>` · LumeSec Elements, Service Map.
 * One demo service in the centre with its consumers on the left and dependencies on the right. Moving pixels show live requests.
 *
 * Demo data: Services and links are the demo inventory and the live rates are simulated; only `svc` (a demo service id) chooses the centred service. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/service-map/deps
 */
export function SvDeps({ svc, onSelect, ...props }: SvDepsProps) {
  return useLumesecElement(
    "sv-deps",
    props,
    { "svc": svc },
    { "select": onSelect },
  );
}
