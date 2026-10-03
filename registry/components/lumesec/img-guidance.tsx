"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type ImgGuidanceProps = React.ComponentProps<"div">;

/** Placeholder: Guidance slider. Being implemented. */
export function ImgGuidance({ className, ...props }: ImgGuidanceProps) {
  return (
    <div data-slot="img-guidance" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Guidance slider
    </div>
  );
}
