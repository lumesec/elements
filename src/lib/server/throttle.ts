import "server-only";

import { RESEND_SECONDS } from "@/lib/account-fields";

const WINDOW_MS = RESEND_SECONDS * 1000;

/**
 * Time of the last email per address. In memory and per process, which is enough to stop one
 * address from being flooded; it lives on globalThis so dev reloads and separate bundles share it.
 */
const g = globalThis as unknown as { __elementsEmailThrottle?: Map<string, number> };

function lastSent() {
  g.__elementsEmailThrottle ??= new Map();
  return g.__elementsEmailThrottle;
}

function prune(now: number) {
  const map = lastSent();
  if (map.size < 500) return;
  for (const [address, at] of map) {
    if (now - at >= WINDOW_MS) map.delete(address);
  }
}

/** Seconds until another email may go to `address`; 0 when it may go now. */
export function secondsUntilNextEmail(address: string) {
  const at = lastSent().get(address.toLowerCase());
  if (at === undefined) return 0;
  return Math.max(0, Math.ceil((at + WINDOW_MS - Date.now()) / 1000));
}

/** Reserves the slot for an email to `address`. Returns false when one went out within the window. */
export function claimEmailSlot(address: string) {
  const now = Date.now();
  prune(now);
  if (secondsUntilNextEmail(address) > 0) return false;
  lastSent().set(address.toLowerCase(), now);
  return true;
}

/** Message shown when an address hits the throttle. Does not reveal whether an account exists. */
export const THROTTLE_MESSAGE = `An email went to this address less than ${RESEND_SECONDS} seconds ago. Wait a moment, then try again.`;
