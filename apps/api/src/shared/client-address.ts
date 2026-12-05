import type { Context } from "hono"

import { UNKNOWN_SOURCE } from "../identity/services/throttle"

// Resolves the caller address that keys the auth throttles. One function per runtime, injected through createApp.
export type ClientAddress = (context: Context) => string

// Cloudflare sets CF-Connecting-IP at the edge and overwrites a client-supplied value; X-Forwarded-For stays ignored.
export const cloudflareClientAddress: ClientAddress = (context) =>
  context.req.header("cf-connecting-ip") ?? UNKNOWN_SOURCE
