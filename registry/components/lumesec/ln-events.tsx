"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/ln-events.element";
import type * as ElementModule from "@/components/lumesec/ln-events.element";

/** The `<ln-events>` element, with its properties and methods. */
export type LnEventsElement = ElementModule.LnEvents;

export interface LnEventsProps extends Omit<LumesecElementProps<LnEventsElement>, "onEvent"> {
  /** Fires for each new event, every 2.6 s unless paused. `m` is the message, `d` the device, `t` the time (HH:MM:SS) and `id` the event ID; `ic` and `fresh` are internal. */
  onEvent?: (event: ElementModule.LnEventsEventMap["event"]) => void;
}

/**
 * Events · `<ln-events>` · LumeSec Elements, Network.
 * Live network event log with severity filters; Pause holds the list, and selecting an event shows its ID, device and time.
 *
 * Demo data: Events are picked at random from a built-in pool of demo messages; nothing can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/network/events
 */
export function LnEvents({ onEvent, ...props }: LnEventsProps) {
  return useLumesecElement(
    "ln-events",
    props,
    {},
    { "event": onEvent },
  );
}
