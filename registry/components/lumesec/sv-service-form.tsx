"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/sv-service-form.element";
import type * as ElementModule from "@/components/lumesec/sv-service-form.element";

/** The `<sv-service-form>` element, with its properties and methods. */
export type SvServiceFormElement = ElementModule.SvServiceForm;

export interface SvServiceFormProps extends Omit<LumesecElementProps<SvServiceFormElement>, "onChange"> {
  /** Fires when the plan passes validation. `service` is the name, `host` a host id, `consumes` a list of service ids (`pgb`, `redis`, `idp`, `s3`, `infer`); `domain` is null unless reverse-proxy exposure is on. The listen address is not included. */
  onChange?: (event: ElementModule.SvServiceFormEventMap["change"]) => void;
}

/**
 * Deploy a service · `<sv-service-form>` · LumeSec Elements, Service Map.
 * Form that plans a service deployment from a template: host, free port, listen address, dependencies and an optional proxy domain.
 *
 * Demo data: The hosts, ports in use, dependencies and existing routes it checks against are the demo inventory; nothing can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/service-map/service-form
 */
export function SvServiceForm({ onChange, ...props }: SvServiceFormProps) {
  return useLumesecElement(
    "sv-service-form",
    props,
    {},
    { "change": onChange },
  );
}
