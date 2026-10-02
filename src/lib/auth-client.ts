"use client";

import { adminClient, inferAdditionalFields, magicLinkClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

/** Browser client for the auth API: magic-link sign-in, session, profile updates, admin calls. */
export const authClient = createAuthClient({
  plugins: [adminClient(), magicLinkClient(), inferAdditionalFields({ user: { company: { type: "string", required: false } } })],
});
