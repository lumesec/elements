"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/sv-route-tester.element";
import type * as ElementModule from "@/components/lumesec/sv-route-tester.element";

/** The `<sv-route-tester>` element, with its properties and methods. */
export type SvRouteTesterElement = ElementModule.SvRouteTester;

export interface SvRouteTesterProps extends Omit<LumesecElementProps<SvRouteTesterElement>, "onRoute"> {
  /** Fires when the walkthrough ends. `status` is 200, 302 (sign-in redirect), 404 (no route), 400 (invalid URL) or `'TLS'` for a failed handshake; `upstream` is the answering service id or null. */
  onRoute?: (event: ElementModule.SvRouteTesterEventMap["route"]) => void;
}

/**
 * Where does this request go? · `<sv-route-tester>` · LumeSec Elements, Service Map.
 * Enter a URL and follow it through TLS, host and path matching, middleware and upstream choice to the demo service that answers.
 *
 * Demo data: Routing follows the demo proxy routes and certificate and the upstream is picked at random; nothing can be set (the URL is typed in). It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/service-map/route-tester
 */
export function SvRouteTester({ onRoute, ...props }: SvRouteTesterProps) {
  return useLumesecElement(
    "sv-route-tester",
    props,
    {},
    { "route": onRoute },
  );
}
