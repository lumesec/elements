"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type ImgSeamsProps = React.ComponentProps<"div">;

/** Placeholder: Content-aware resize. Being implemented. */
export function ImgSeams({ className, ...props }: ImgSeamsProps) {
  return (
    <div data-slot="img-seams" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Content-aware resize
    </div>
  );
}
