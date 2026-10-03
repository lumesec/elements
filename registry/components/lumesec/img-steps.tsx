"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type ImgStepsProps = React.ComponentProps<"div">;

/** Placeholder: Step scrubber. Being implemented. */
export function ImgSteps({ className, ...props }: ImgStepsProps) {
  return (
    <div data-slot="img-steps" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Step scrubber
    </div>
  );
}
