"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type ImgPaletteProps = React.ComponentProps<"div">;

/** Placeholder: Palette growth. Being implemented. */
export function ImgPalette({ className, ...props }: ImgPaletteProps) {
  return (
    <div data-slot="img-palette" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Palette growth
    </div>
  );
}
