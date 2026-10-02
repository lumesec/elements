"use client";

import { hiddenLoaders } from "@/generated/hidden-loaders";
import { loaders } from "@/generated/loaders";

// Imported only by the admin-only pages: adds the hidden collections' element loaders to the previews, so the
// public client bundles never reference those modules.
Object.assign(loaders, hiddenLoaders);

/** Renders nothing; including it on a page registers the hidden loaders. */
export function HiddenLoaders() {
  return null;
}
