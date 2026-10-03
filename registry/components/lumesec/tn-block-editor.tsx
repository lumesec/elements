"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type TnBlockEditorProps = React.ComponentProps<"div">;

/** Placeholder: Block editor. Being implemented. */
export function TnBlockEditor({ className, ...props }: TnBlockEditorProps) {
  return (
    <div data-slot="tn-block-editor" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Block editor
    </div>
  );
}
