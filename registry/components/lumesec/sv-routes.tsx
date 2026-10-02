"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/sv-routes.element";
import type * as ElementModule from "@/components/lumesec/sv-routes.element";

/** The `<sv-routes>` element, with its properties and methods. */
export type SvRoutesElement = ElementModule.SvRoutes;

export interface SvRoutesProps extends Omit<LumesecElementProps<SvRoutesElement>, "onReorder" | "onChange"> {
  /** Fires when a route moves. `route` is host plus path, `position` the new 1-based position. */
  onReorder?: (event: ElementModule.SvRoutesEventMap["reorder"]) => void;
  /** Fires when a route is added. `host` includes the path when it is not `/`. */
  onChange?: (event: ElementModule.SvRoutesEventMap["change"]) => void;
}

/**
 * Routes · `<sv-routes>` · LumeSec Elements, Service Map.
 * Reverse-proxy routes in priority order, reordered by drag or Alt and arrow keys. A route that a broader one above always catches is shadowed.
 *
 * Demo data: The routes and their upstreams are the demo inventory; nothing can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/service-map/routes
 */
export function SvRoutes({ onReorder, onChange, ...props }: SvRoutesProps) {
  return useLumesecElement(
    "sv-routes",
    props,
    {},
    { "reorder": onReorder, "change": onChange },
  );
}
