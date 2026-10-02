"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/ln-spectrum.element";
import type * as ElementModule from "@/components/lumesec/ln-spectrum.element";

/** The `<ln-spectrum>` element, with its properties and methods. */
export type LnSpectrumElement = ElementModule.LnSpectrum;

export interface LnSpectrumProps extends Omit<LumesecElementProps<LnSpectrumElement>, "onChannel"> {
  /** Fires after the network has moved to a cleaner channel. Not fired when the current channel is already the cleanest. */
  onChannel?: (event: ElementModule.LnSpectrumEventMap["channel"]) => void;
}

/**
 * Channel scan · `<ln-spectrum>` · LumeSec Elements, Network.
 * Channel scan per band showing each network by width and signal; one button moves your network to the channel with the least overlap.
 *
 * Demo data: The channel scan of neighbouring networks is invented; nothing can be set. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/network/spectrum
 */
export function LnSpectrum({ onChannel, ...props }: LnSpectrumProps) {
  return useLumesecElement(
    "ln-spectrum",
    props,
    {},
    { "channel": onChannel },
  );
}
