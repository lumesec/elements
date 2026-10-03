"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type HomeFloorplanProps = React.ComponentProps<"div">;

/** Placeholder: Floor plan. Being implemented. */
export function HomeFloorplan({ className, ...props }: HomeFloorplanProps) {
  return (
    <div data-slot="home-floorplan" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Floor plan
    </div>
  );
}
