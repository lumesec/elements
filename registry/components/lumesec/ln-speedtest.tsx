"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/ln-speedtest.element";
import type * as ElementModule from "@/components/lumesec/ln-speedtest.element";

/** The `<ln-speedtest>` element, with its properties and methods. */
export type LnSpeedtestElement = ElementModule.LnSpeedtest;

export interface LnSpeedtestProps extends Omit<LumesecElementProps<LnSpeedtestElement>, "label" | "site" | "data" | "onResult"> {
  /** Title above the figure. With `data` or `measure` set and no `label`, the title is "Internet". Default: `WAN 1 · Fibre`. */
  label?: string;
  /** Local end of the lane. With `data` or `measure` set and no `site`, it reads "This network". Default: `Main site`. */
  site?: string;
  /** Finished results to show without running: one `{ down, up, ping, jitter?, server?, date? }` record (Mbit/s and ms, `date` as an ISO string or epoch ms) or a list of them, newest first. The first fills the figures; up to three fill the history. Observed. */
  data?: ElementModule.LnSpeedtestDatum | readonly ElementModule.LnSpeedtestDatum[];
  /** Fires when a run finishes. `ping` and `jitter` are in ms; `down` and `up` are in Mb/s; `date` is an ISO string. `simulated` is true when the run was the built-in simulation (no `measure` set) and the figures are invented. */
  onResult?: (event: ElementModule.LnSpeedtestEventMap["result"]) => void;
}

/**
 * Speed test · `<ln-speedtest>` · LumeSec Elements, Network.
 * Speed test for latency, download and upload against a test server that keeps the three latest results for comparison; simulated unless you set `measure`.
 *
 * Data: Set `measure` to run your own test, or pass finished results as `data`; without either the results are invented and Run test is a simulation.
 * @see https://elements.lumesec.ai/components/network/speedtest
 */
export function LnSpeedtest({ label, site, data, onResult, ...props }: LnSpeedtestProps) {
  return useLumesecElement(
    "ln-speedtest",
    props,
    { "label": label, "site": site, "data": data },
    { "result": onResult },
  );
}
