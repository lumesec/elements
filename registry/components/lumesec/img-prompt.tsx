"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type ImgPromptProps = React.ComponentProps<"div">;

/** Placeholder: Prompt card. Being implemented. */
export function ImgPrompt({ className, ...props }: ImgPromptProps) {
  return (
    <div data-slot="img-prompt" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Prompt card
    </div>
  );
}
