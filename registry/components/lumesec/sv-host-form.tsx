"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/sv-host-form.element";
import type * as ElementModule from "@/components/lumesec/sv-host-form.element";

/** The `<sv-host-form>` element, with its properties and methods. */
export type SvHostFormElement = ElementModule.SvHostForm;

export interface SvHostFormProps extends Omit<LumesecElementProps<SvHostFormElement>, "onChange"> {
  /** Fires when a host passes validation. The element does not store the host elsewhere; handle the event to persist it. */
  onChange?: (event: ElementModule.SvHostFormEventMap["change"]) => void;
}

/**
 * Register a host · `<sv-host-form>` · LumeSec Elements, Service Map.
 * Form that registers a host after checking the name is unique and the IPv4 address sits in the chosen network and is not in use.
 *
 * Demo data: The networks, hypervisors and the names and addresses it checks against are the demo inventory; nothing can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/service-map/host-form
 */
export function SvHostForm({ onChange, ...props }: SvHostFormProps) {
  return useLumesecElement(
    "sv-host-form",
    props,
    {},
    { "change": onChange },
  );
}
