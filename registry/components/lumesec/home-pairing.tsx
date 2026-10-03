"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type HomePairingProps = React.ComponentProps<"div">;

/** Placeholder: Device pairing. Being implemented. */
export function HomePairing({ className, ...props }: HomePairingProps) {
  return (
    <div data-slot="home-pairing" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Device pairing
    </div>
  );
}
