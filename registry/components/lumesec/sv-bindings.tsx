"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/sv-bindings.element";
import type * as ElementModule from "@/components/lumesec/sv-bindings.element";

/** The `<sv-bindings>` element, with its properties and methods. */
export type SvBindingsElement = ElementModule.SvBindings;

export interface SvBindingsProps extends Omit<LumesecElementProps<SvBindingsElement>, "onChange"> {
  /** Fires when a listen address is chosen. `service` is the display name, for example `Redis`; `bind` is `0.0.0.0`, `127.0.0.1` or the host address. */
  onChange?: (event: ElementModule.SvBindingsEventMap["change"]) => void;
}

/**
 * Listen addresses · `<sv-bindings>` · LumeSec Elements, Service Map.
 * Listen address of each demo service, switchable between all interfaces, the host address and localhost. Public non-proxy listeners are flagged.
 *
 * Demo data: The eight services, their hosts and listen addresses come from the demo inventory; nothing can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/service-map/bindings
 */
export function SvBindings({ onChange, ...props }: SvBindingsProps) {
  return useLumesecElement(
    "sv-bindings",
    props,
    {},
    { "change": onChange },
  );
}
