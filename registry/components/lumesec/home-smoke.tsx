"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type HomeSmokeProps = React.ComponentProps<"div">;

/** Placeholder: Smoke alarm. Being implemented. */
export function HomeSmoke({ className, ...props }: HomeSmokeProps) {
  return (
    <div data-slot="home-smoke" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Smoke alarm
    </div>
  );
}
