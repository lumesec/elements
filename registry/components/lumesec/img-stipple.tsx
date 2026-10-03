"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type ImgStippleProps = React.ComponentProps<"div">;

/** Placeholder: Stipple relax. Being implemented. */
export function ImgStipple({ className, ...props }: ImgStippleProps) {
  return (
    <div data-slot="img-stipple" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Stipple relax
    </div>
  );
}
