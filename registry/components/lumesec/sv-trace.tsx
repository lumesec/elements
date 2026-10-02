"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/sv-trace.element";
import type * as ElementModule from "@/components/lumesec/sv-trace.element";

/** The `<sv-trace>` element, with its properties and methods. */
export type SvTraceElement = ElementModule.SvTrace;

export interface SvTraceProps extends Omit<LumesecElementProps<SvTraceElement>, "onSelect" | "onReplay"> {
  /** Fires when a span row is clicked. `span` is the service id of that span; the same id can occur more than once in a trace. */
  onSelect?: (event: ElementModule.SvTraceEventMap["select"]) => void;
  /** Fires when a replay finishes, with the trace label, for example `GET api.lumesec.local/v1/projects`. */
  onReplay?: (event: ElementModule.SvTraceEventMap["replay"]) => void;
}

/**
 * Trace · `<sv-trace>` · LumeSec Elements, Service Map.
 * Waterfall of one request across demo services. Replay sweeps a cursor through time and lights each span while it runs.
 *
 * Demo data: The two traces and their spans are hard-coded; nothing can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/service-map/trace
 */
export function SvTrace({ onSelect, onReplay, ...props }: SvTraceProps) {
  return useLumesecElement(
    "sv-trace",
    props,
    {},
    { "select": onSelect, "replay": onReplay },
  );
}
