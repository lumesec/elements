"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/sv-service-card.element";
import type * as ElementModule from "@/components/lumesec/sv-service-card.element";

/** The `<sv-service-card>` element, with its properties and methods. */
export type SvServiceCardElement = ElementModule.SvServiceCard;

export interface SvServiceCardProps extends Omit<LumesecElementProps<SvServiceCardElement>, "svc" | "onRestart"> {
  /** Service id from the demo inventory, for example `api-1`, `pg`, `redis` or `infer`. Unknown ids fall back to `api-1`. Read once on first connect. Default: `api-1`. */
  svc?: string;
  /** Fires when a restart finishes, with the service id. */
  onRestart?: (event: ElementModule.SvServiceCardEventMap["restart"]) => void;
}

/**
 * Service card · `<sv-service-card>` · LumeSec Elements, Service Map.
 * Card for one demo service with ports, exposure, a 60-second request-rate sparkline, consumer and dependency counts, and a restart.
 *
 * Demo data: The service, ports and counts come from the demo inventory and the request rate and latency are simulated; only `svc` (a demo service id) chooses which demo service is shown. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/service-map/service-card
 */
export function SvServiceCard({ svc, onRestart, ...props }: SvServiceCardProps) {
  return useLumesecElement(
    "sv-service-card",
    props,
    { "svc": svc },
    { "restart": onRestart },
  );
}
