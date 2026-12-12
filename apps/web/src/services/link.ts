// An incoming link, typed like the routes (D26): `auth` links belong to the signed-out flows, `app` links to the signed-in one.
export type AuthLink =
  | { readonly kind: "verifyEmail"; readonly code: string }
  | { readonly kind: "resetPassword"; readonly code: string }

export type AppLink = { readonly kind: "confirmEmail"; readonly code: string }

export type Link =
  | { readonly kind: "auth"; readonly link: AuthLink }
  | { readonly kind: "app"; readonly link: AppLink }

export const codeLinkChannelName = "harness-code-link"

const codePattern = /^\d{6}$/

// A code that is not exactly 6 digits is ignored (D10).
const isCode = (value: unknown): value is string => typeof value === "string" && codePattern.test(value)

// /code-link/<flow>#<code> from the email (D13, D23); anything else is not a link.
export const parseLink = (location: { readonly pathname: string; readonly hash: string }): Link | undefined => {
  const code = location.hash.slice(1)
  if (!isCode(code)) return undefined
  switch (location.pathname) {
    case "/code-link/verify":
      return { kind: "auth", link: { kind: "verifyEmail", code } }
    case "/code-link/reset":
      return { kind: "auth", link: { kind: "resetPassword", code } }
    case "/code-link/email-change":
      return { kind: "app", link: { kind: "confirmEmail", code } }
    default:
      return undefined
  }
}

// Narrows what arrives on the channel: any tab of the origin can post, so the shape is checked (D16).
export const readLink = (value: unknown): Link | undefined => {
  if (typeof value !== "object" || value === null) return undefined
  const { kind, link } = value as { kind?: unknown; link?: { kind?: unknown; code?: unknown } | null }
  if (typeof link !== "object" || link === null || !isCode(link.code)) return undefined
  const code = link.code
  if (kind === "auth" && link.kind === "verifyEmail") return { kind, link: { kind: "verifyEmail", code } }
  if (kind === "auth" && link.kind === "resetPassword") return { kind, link: { kind: "resetPassword", code } }
  if (kind === "app" && link.kind === "confirmEmail") return { kind, link: { kind: "confirmEmail", code } }
  return undefined
}

// The relay messages on the channel (D16). The token never travels: only the link, which holds the code.
export type CodeLinkMessage = { readonly type: "link"; readonly link: Link } | { readonly type: "ack" }
