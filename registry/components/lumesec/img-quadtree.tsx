"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type ImgQuadtreeProps = React.ComponentProps<"div">;

/** Placeholder: Quadtree refine. Being implemented. */
export function ImgQuadtree({ className, ...props }: ImgQuadtreeProps) {
  return (
    <div data-slot="img-quadtree" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Quadtree refine
    </div>
  );
}
