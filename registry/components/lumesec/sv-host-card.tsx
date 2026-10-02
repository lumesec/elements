"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/sv-host-card.element";
import type * as ElementModule from "@/components/lumesec/sv-host-card.element";

/** The `<sv-host-card>` element, with its properties and methods. */
export type SvHostCardElement = ElementModule.SvHostCard;

export interface SvHostCardProps extends Omit<LumesecElementProps<SvHostCardElement>, "host" | "onRestart"> {
  /** Host id from the demo inventory: `edge-01`, `app-01`, `app-02`, `auth-01`, `mon-01`, `db-01`, `cache-01`, `gpu-01` or `store-01`. Unknown ids fall back to `db-01`. Read once on first connect. Default: `db-01`. */
  host?: string;
  /** Fires when a restart finishes, with the host id. */
  onRestart?: (event: ElementModule.SvHostCardEventMap["restart"]) => void;
}

/**
 * Host card · `<sv-host-card>` · LumeSec Elements, Service Map.
 * Card for one demo host with kind, address, live CPU and memory, and each service with its ports and request rate.
 *
 * Demo data: The host, its services, CPU, memory and request rates come from the demo inventory and are simulated; only `host` (a demo host id) chooses which demo host is shown. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/service-map/host-card
 */
export function SvHostCard({ host, onRestart, ...props }: SvHostCardProps) {
  return useLumesecElement(
    "sv-host-card",
    props,
    { "host": host },
    { "restart": onRestart },
  );
}
