"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/sv-map.element";
import type * as ElementModule from "@/components/lumesec/sv-map.element";

/** The `<sv-map>` element, with its properties and methods. */
export type SvMapElement = ElementModule.SvMap;

export interface SvMapProps extends Omit<LumesecElementProps<SvMapElement>, "label" | "height" | "fill" | "onSelect" | "onFollow" | "onChange" | "onMove"> {
  /** Title shown in the toolbar. Read once on first connect. Default: `Main site · Production`. */
  label?: string;
  /** Stage height in pixels. Without it the stage is 600 px tall in wide containers and sizes itself to the content under 640 px. Read once on first connect. Default: `600`. */
  height?: number;
  /** Presence attribute. The map fills the height of its parent, with a stage of at least 360 px. Use it for `<sv-map slot="main" fill>` inside `sv-shell`. Default: `false`. */
  fill?: boolean;
  /** Fires when a service row or host card is selected by click, Enter or Space, or from the inspector. `svc` is a service id such as `api-1`, `host` a host id such as `db-01`. Clearing the selection does not fire it. */
  onSelect?: (event: ElementModule.SvMapEventMap["select"]) => void;
  /** Fires when a route is chosen in the Follow menu. `route` is host plus path (`api.lumesec.local/v1/infer`), `services` the ids of the upstreams and every service they depend on. */
  onFollow?: (event: ElementModule.SvMapEventMap["follow"]) => void;
  /** Fires when the plan changes: a service added from the host inspector (`service` is its name), a service removed in Edit mode, or a dependency drawn in Edit mode (`from` and `to` are service ids). `sv-shell` queues these. */
  onChange?: (event: ElementModule.SvMapEventMap["change"]) => void;
  /** Fires after a host card is dragged with the pointer, with its new world position in pixels. Keyboard moves do not fire it. */
  onMove?: (event: ElementModule.SvMapEventMap["move"]) => void;
}

/**
 * Service map · `<sv-map>` · LumeSec Elements, Service Map.
 * Pan-and-zoom map of demo hosts and their services, linked by proxy routes and dependencies that carry live request traffic.
 *
 * Demo data: Hosts, services, links and routes are the demo inventory and the request rates are simulated; only the title (`label`) can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/service-map/map
 */
export function SvMap({ label, height, fill, onSelect, onFollow, onChange, onMove, ...props }: SvMapProps) {
  return useLumesecElement(
    "sv-map",
    props,
    { "label": label, "height": height, "fill": fill },
    { "select": onSelect, "follow": onFollow, "change": onChange, "move": onMove },
  );
}
