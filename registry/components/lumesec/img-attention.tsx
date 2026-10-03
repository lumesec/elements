"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type ImgAttentionProps = React.ComponentProps<"div">;

/** Placeholder: Word heatmap. Being implemented. */
export function ImgAttention({ className, ...props }: ImgAttentionProps) {
  return (
    <div data-slot="img-attention" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Word heatmap
    </div>
  );
}
