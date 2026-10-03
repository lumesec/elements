"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type ImgInterlaceProps = React.ComponentProps<"div">;

/** Placeholder: Interlaced load. Being implemented. */
export function ImgInterlace({ className, ...props }: ImgInterlaceProps) {
  return (
    <div data-slot="img-interlace" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Interlaced load
    </div>
  );
}
