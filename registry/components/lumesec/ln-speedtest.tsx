"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/ln-speedtest.element";
import type * as ElementModule from "@/components/lumesec/ln-speedtest.element";

/** The `<ln-speedtest>` element, with its properties and methods. */
export type LnSpeedtestElement = ElementModule.LnSpeedtest;

export interface LnSpeedtestProps extends Omit<LumesecElementProps<LnSpeedtestElement>, "onResult"> {
  /** Fires when a run finishes. `ping` is in ms; `down` and `up` are in Mb/s. */
  onResult?: (event: ElementModule.LnSpeedtestEventMap["result"]) => void;
}

/**
 * Speed test · `<ln-speedtest>` · LumeSec Elements, Network.
 * Speed test that measures latency, then download and upload against a test server, and keeps the three latest results for comparison.
 * @see https://elements.lumesec.ai/components/network/speedtest
 */
export function LnSpeedtest({ onResult, ...props }: LnSpeedtestProps) {
  return useLumesecElement(
    "ln-speedtest",
    props,
    {  },
    { "result": onResult },
  );
}
