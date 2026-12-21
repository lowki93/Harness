---
paths:
  - "apps/web/**"
---

# Web Conventions

Code conventions for the React web app in `apps/web`. They describe what the current code does; new code follows them.

## 1) Skills to load

- `agentic-typescript-engineer` for any TypeScript written in `apps/web`.
- `agentic-code-testing` when writing or reviewing tests (see `testing.md`).

## Layout

- `src/` root keeps only `main.tsx` and `App.tsx`.
- `src/services/`: everything that is not UI: `api.ts` (the single `apiClient`), `requests/` (one module per resource, plus `errors.ts`), `router.ts` (`Route` is `"/login" | "/signup" | "/verify" | "/activities" | "/activities/new" | "/notifications" | "/settings" | "/settings/notifications" | "/account/password" | "/account/email" | "/account/profile" | "/account/security" | "/account/security/passkeys" | "/account/security/passkeys/new" | "/account/email/verify"` (plus the reset, delete, devices and code-link routes); `"/verify"` resolves only while a verification is pending, the `/activities*`, `/notifications`, `/settings*` and `/account/*` routes only when signed in, and `"/account/email/verify"` only while an email change is pending; signed in, any other path (including `/`) resolves to `"/notifications"`, the landing page (D29, D37), and the pages that went Back to the home now go to `"/settings"`), `session.tsx` (session provider, also holds the in-memory `PendingVerification` `{ email, verificationToken }` behind `startVerification` / `clearVerification`; a refresh drops it; it also holds the in-memory `PendingEmailChange` `{ email }` behind `startEmailChange` / `clearEmailChange` / `confirmEmailChange` (the confirmed email becomes the session email), the one-shot `status` ("Password changed" / "Email changed") behind `announce` / `clearStatus`, and `dropIfUnauthenticated(error)` which signs out on a 401), `session-storage.ts`, `messages.ts` (formatters `apiErrorMessage(error, context)`, `credentialsMessage(error)` and `activityInputMessage(error)`, context is `"logIn" | "signUp" | "verify" | "changePassword" | "changeEmail" | "confirmEmail"`), `profile-input.ts` (`validateUsername`, `validateFullName`, `normalizeProfile`, `initials`; `ProfileError`: `usernameLength`, `usernameCharacters`, `fullNameLength`, formatted by `profileMessage`), `activity-input.ts` (`fieldRules`, one rule per field used for blur and for Save; `parseActivity(fields, now)` returns `{ request }` or `{ errors }`; `sportLabel`; `ActivityError`: `name`, `nameLength`, `sport`, `start`, `startFuture`, `duration`, `distance`, `distanceNegative`, `descriptionLength`, formatted by `activityInputMessage`), `strava-authorization.ts` (the OAuth `state` kept in `sessionStorage`: `beginAuthorization(authorizeUrl)`, `hasReturn` and `checkReturn(search)` for the return from Strava), `credentials-error.ts` (`CredentialsError`: `missingEmail`, `missingPassword`, `invalidEmail`, `invalidPassword`, `passwordsDiffer`).
- `src/pages/`: one component per route. `src/components/`: shared UI pieces grouped by type (`brand/`, `control/`, `field/`, `feedback/`, `content/` for anything else). `src/styles/`: `tokens.css`, `button.css`, `field.css`, `card.css`, `feedback.css`, `layout.css`, imported from `main.tsx` in that order, see `design-system.md`.
- The profile shown on Signed-in and Profile is the `["profile"]` query (`profileQuery` in `requests/users.ts`): reloaded on mount unless the live stream is up, kept for the whole signed-in session (`gcTime: Infinity`), written by the stream and by a confirmed email change, and read through the `["session"]` query so the launch check and the first read share one request.
- Pages keep error models in state (a `CredentialsError` from local validation, the failed mutation for an API error code) and format copy at render through `messages.ts`; they never store copy strings.
- Tests mirror `src/` under `tests/` (example: `src/services/requests/auth.ts` → `tests/services/requests/auth.test.ts`).

## 2) Components and exports

- Components are React function components written as arrow functions: `export const App = () => { ... }`.
- Use named exports only. No default exports.

## 3) Server state

- Server state goes through TanStack Query: `useQuery` with a stable `queryKey` (example: `["health"]`).
- Query functions live outside the component (example: `fetchHealth` in `src/services/requests/health.ts`).
- A query function throws on failure so the query reaches its error state. Never return an error value as data.
- Request functions live in `src/services/requests/`, one module per API resource prefix (`health.ts` → `/health`, `sessions.ts` → `/v1/sessions`, `passkeys.ts` → `/v1/passkeys`, `notifications.ts` → `/v1/notifications`), never in components.
- The `QueryClient` is created and provided in `main.tsx`; components never create one.

## 4) API access

- Call the API only through the generated `@harness/web-client`, via `apiClient` in `src/services/api.ts`, from a request function in `src/services/requests/` (`unwrap(apiClient.GET("/health"))`). `apiClient` stays the single entry point.
- Wrap each call in `unwrap` from `src/services/requests/errors.ts`: a non-2xx response throws `HttpError(status, code?)` where `code` is the `ErrorResponse.code` decoded from the body (`invalid_input`, `unauthenticated`, `session_expired`, `email_taken`, `incorrect_code`, `code_expired`, `incorrect_password`, `email_unchanged`, `username_taken`, `avatar_not_uploaded`, `storage_unavailable`, `strava_not_connected`, `strava_connection_ended`, `strava_scope_missing`, `strava_unavailable`, `too_many_attempts`, `passkey_rejected`, `passkey_limit_reached`, `internal_error`) and stays `undefined` for a missing, unparsable or unknown code, a rejected fetch throws `TransportError`, an unparsable body throws `DecodingError`. A call whose success is 204 No Content (`POST /v1/auth/log-out`) uses `unwrapNoContent`, which resolves to `undefined` without a body; a call that answers a body on one success and 204 on another (`POST /v1/auth/password-reset/confirm`) uses `unwrapOrNoContent`. Components only see these typed errors. No runtime schema validation.
- The session token never reaches the browser code: `signUp` and `logIn` resolve to an `AuthOutcome` (`{ status: "signedIn", email }` or `{ status: "verificationRequired", email, verificationToken }`, told apart by the `verificationToken` key) and `verify` resolves to `{ email }` (the HttpOnly cookie carries the session, sent same origin through `/api`; the `verificationToken` only binds the code screen and lives in memory), and `src/services/session-storage.ts` keeps only the email in `localStorage`, guarded against a throwing storage.
- No hand-written `fetch` calls and no hand-written API types: types come from the generated client.
- One recorded exception (D28): `src/services/requests/avatar.ts` makes a plain `fetch` PUT of the photo to the presigned storage URL, because that URL is on the storage host and not the API. It sends only the exact `Content-Type` and `credentials: "omit"`: the session cookie never goes to storage. Failures map to the same typed errors (`TransportError`, `HttpError(status)`). Every other call still goes through `apiClient`.
- When the contract changes, regenerate with `bun run generate` (the contract is code-first, see `docs/tech/adr/0005-contract-is-code-first.md`). Never edit `packages/web-client` by hand.

## 5) Rendering states

- Render the three query states explicitly: pending, error, data.
- Every state has visible text (example: "API: checking", "API unreachable", "API: ok"). Pending may render a placeholder (ADR-0036) whose text is a visually-hidden `role="status"` label ("Loading settings"); it still counts as the state's text.

## 6) Accessibility

- Use semantic elements (`main`, `h1`, `p`) before generic `div`/`span`.
- Live status text carries `role="status"`.
- Anything a test or a user must find has a role or an accessible name.

## 7) Formatting and types

- No semicolons, double quotes, trailing commas in multi-line literals.
- TypeScript is strict as set in `tsconfig.base.json`: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `verbatimModuleSyntax`, `isolatedModules`. Code must compile under all of them without `any` or non-null assertions.
- Use `import type` / inline `type` imports for type-only imports (`verbatimModuleSyntax`).
- Throw on missing required DOM or config (example: `Missing #root element`) instead of continuing silently.
