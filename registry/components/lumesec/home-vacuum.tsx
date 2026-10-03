"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type HomeVacuumProps = React.ComponentProps<"div">;

/** Placeholder: Robot vacuum. Being implemented. */
export function HomeVacuum({ className, ...props }: HomeVacuumProps) {
  return (
    <div data-slot="home-vacuum" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Robot vacuum
    </div>
  );
}
