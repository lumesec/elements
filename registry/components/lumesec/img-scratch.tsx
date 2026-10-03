"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type ImgScratchProps = React.ComponentProps<"div">;

/** Placeholder: Scratch to reveal. Being implemented. */
export function ImgScratch({ className, ...props }: ImgScratchProps) {
  return (
    <div data-slot="img-scratch" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Scratch to reveal
    </div>
  );
}
