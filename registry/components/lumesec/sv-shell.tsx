"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/sv-shell.element";
import type * as ElementModule from "@/components/lumesec/sv-shell.element";

/** The `<sv-shell>` element, with its properties and methods. */
export type SvShellElement = ElementModule.SvShell;

export interface SvShellProps extends Omit<LumesecElementProps<SvShellElement>, "height" | "onNavigate" | "onEnvironment" | "onSearch" | "onApply"> {
  /** Shell height in pixels. Read once on first connect. Default: `780`. */
  height?: number;
  /** Fires when a navigation item is clicked. `view` is `overview`, `map`, `hosts`, `services`, `ports`, `proxy`, `certs`, `changes` or `settings`. The shell marks the item current and updates the breadcrumb; swapping the content is up to you. */
  onNavigate?: (event: ElementModule.SvShellEventMap["navigate"]) => void;
  /** Fires when an environment button is clicked. `env` is `Production` or `Staging`. */
  onEnvironment?: (event: ElementModule.SvShellEventMap["environment"]) => void;
  /** Fires when Enter is pressed in the search field. */
  onSearch?: (event: ElementModule.SvShellEventMap["search"]) => void;
  /** Fires when Apply finishes, with the number of changes applied. */
  onApply?: (event: ElementModule.SvShellEventMap["apply"]) => void;
}

/**
 * Application shell · `<sv-shell>` · LumeSec Elements, Service Map.
 * Application shell with navigation, environment switch, search and a queue that collects planned changes from the components inside it.
 *
 * Demo data: The navigation counts, the site name and the agent-sync clock are fixed demo values; the pending-changes queue lists the real `change` events of its children. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/service-map/shell
 */
export function SvShell({ height, onNavigate, onEnvironment, onSearch, onApply, ...props }: SvShellProps) {
  return useLumesecElement(
    "sv-shell",
    props,
    { "height": height },
    { "navigate": onNavigate, "environment": onEnvironment, "search": onSearch, "apply": onApply },
  );
}
