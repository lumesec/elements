"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type HomeGarageProps = React.ComponentProps<"div">;

/** Placeholder: Garage door. Being implemented. */
export function HomeGarage({ className, ...props }: HomeGarageProps) {
  return (
    <div data-slot="home-garage" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Garage door
    </div>
  );
}
