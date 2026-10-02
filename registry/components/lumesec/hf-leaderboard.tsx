"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/hf-leaderboard.element";
import type * as ElementModule from "@/components/lumesec/hf-leaderboard.element";

/** The `<hf-leaderboard>` element, with its properties and methods. */
export type HfLeaderboardElement = ElementModule.HLeaderboard;

export interface HfLeaderboardProps extends Omit<LumesecElementProps<HfLeaderboardElement>, "label"> {
  /** Heading text. Read once on connect. Default: `Merged PRs this quarter`. */
  label?: string;
}

/**
 * Live leaderboard · `<hf-leaderboard>` · LumeSec Elements, Pixel HD.
 * Live leaderboard: scores tick up, overtaking rows slide past each other with trails, ranks roll and the leader gets a ring.
 * @see https://elements.lumesec.ai/components/pixel-hd/leaderboard
 */
export function HfLeaderboard({ label, ...props }: HfLeaderboardProps) {
  return useLumesecElement(
    "hf-leaderboard",
    props,
    { "label": label },
    {  },
  );
}
