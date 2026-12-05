import { getConnInfo } from "hono/bun"

import { UNKNOWN_SOURCE } from "../identity/services/throttle"
import type { ClientAddress } from "./client-address"

// Kept apart from client-address.ts: hono/bun reads the Bun global at load, so the Worker bundle must not import it.
// The connection IP seen by Bun (D26). Without a Bun server (no env) the caller falls into the shared bucket.
export const bunClientAddress: ClientAddress = (context) => {
  try {
    return getConnInfo(context).remote.address ?? UNKNOWN_SOURCE
  } catch {
    return UNKNOWN_SOURCE
  }
}
