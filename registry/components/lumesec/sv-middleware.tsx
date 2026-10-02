"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/sv-middleware.element";
import type * as ElementModule from "@/components/lumesec/sv-middleware.element";

/** The `<sv-middleware>` element, with its properties and methods. */
export type SvMiddlewareElement = ElementModule.SvMiddleware;

export interface SvMiddlewareProps extends Omit<LumesecElementProps<SvMiddlewareElement>, "onChange"> {
  /** Fires when a step is switched on or off. `middleware` is the step name, for example `Rate limit`. */
  onChange?: (event: ElementModule.SvMiddlewareEventMap["change"]) => void;
}

/**
 * Middleware chain · `<sv-middleware>` · LumeSec Elements, Service Map.
 * Middleware chain of one demo proxy route with switchable steps. Above 200 req/s the rate limiter answers the excess with 429.
 *
 * Demo data: The route, the six middleware steps and their settings are hard-coded; nothing can be set (the incoming rate comes from the slider). It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/service-map/middleware
 */
export function SvMiddleware({ onChange, ...props }: SvMiddlewareProps) {
  return useLumesecElement(
    "sv-middleware",
    props,
    {},
    { "change": onChange },
  );
}
