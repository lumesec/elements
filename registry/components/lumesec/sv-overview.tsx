"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/sv-overview.element";
import type * as ElementModule from "@/components/lumesec/sv-overview.element";

/** The `<sv-overview>` element, with its properties and methods. */
export type SvOverviewElement = ElementModule.SvOverview;

export type SvOverviewProps = LumesecElementProps<SvOverviewElement>;

/**
 * Overview · `<sv-overview>` · LumeSec Elements, Service Map.
 * Incoming requests per second as a large headline beside a dotted 60-second chart, over tiles for hosts, services, ports, routes and certificates.
 *
 * Demo data: The request rate is simulated and the tile figures are fixed demo values (Hosts counts the demo hosts); nothing can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/service-map/overview
 */
export function SvOverview({ ...props }: SvOverviewProps) {
  return useLumesecElement(
    "sv-overview",
    props,
    {},
    {},
  );
}
