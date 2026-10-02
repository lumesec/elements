"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/sv-catalog.element";
import type * as ElementModule from "@/components/lumesec/sv-catalog.element";

/** The `<sv-catalog>` element, with its properties and methods. */
export type SvCatalogElement = ElementModule.SvCatalog;

export interface SvCatalogProps extends Omit<LumesecElementProps<SvCatalogElement>, "onSelect"> {
  /** Fires when a service is clicked. `service` is the display name, for example `AIOP API`, because one entry can cover several instances. */
  onSelect?: (event: ElementModule.SvCatalogEventMap["select"]) => void;
}

/**
 * Service catalog · `<sv-catalog>` · LumeSec Elements, Service Map.
 * Searchable catalog of the demo services grouped by role, with every host each one runs on and the ports it uses.
 *
 * Demo data: The services, versions, hosts and ports are the demo inventory; nothing can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/service-map/catalog
 */
export function SvCatalog({ onSelect, ...props }: SvCatalogProps) {
  return useLumesecElement(
    "sv-catalog",
    props,
    {},
    { "select": onSelect },
  );
}
