# 0031 - Code emails carry a link that prefills the code

**Status:** Accepted
**Date:** 2026-12-08

## Context

The three code emails (sign-up, password reset, email change) hold only a 6-digit code the User copies by hand ([ADR-0022](0022-signup-email-verification-by-code.md) D6, [ADR-0024](0024-password-reset-by-emailed-code.md) D3 rejected a link). Reading the email on the same device makes the copy step friction. This ADR records the product, functional and technical decisions. D ids are from the work item `decisions.md`.

## Decision

- **Shortcut, not a magic link (D1).** The email holds a button that opens the app (or web) on the code screen with the code prefilled. The User still taps Verify; nothing signs in or verifies by itself ([ADR-0020](0020-auth-form-validation-timing-and-button-gating.md) D18). The code stays the primary mechanism and can still be typed.
- **Emails (D2).** `signup-code`, `password-reset-code` and `email-change-code`.
- **Platforms (D3).** iOS (universal links), Android (App Links) and web, in the same feature (parity, [ADR-0020](0020-auth-form-validation-timing-and-button-gating.md)).
- **Same device only (D4).** The link works where the flow is pending in memory; elsewhere a fallback. Cross-device is out of scope until users get stuck. The verification token stays client-held and out of the link ([ADR-0022](0022-signup-email-verification-by-code.md) D19), so the URL is never a bearer credential.
- **Environments (D5).** Staging and dev (the console mailer prints the link). Production is out of scope until a production domain exists.
- **Web relay (D7).** The link opens a new tab without the pending flow; it hands the code to the open Harness tab with a pending flow of the same kind, which prefills its code field, and the new tab says so. No such tab answers: the no-pending behaviour (D9). The token stays in memory.
- **Pending flow (D8).** With a matching signup, reset or email-change flow pending on this client, the link shows that flow's code screen with the code prefilled. Verify is not pressed; wrong, expired or used code errors are unchanged.
- **No pending flow (D9).** The client lands where it goes today without a pending flow (log in or home) with a notice: open the link on the device where you asked for the code, or type the code there. A pending flow of another kind is left untouched.

### Technical design

- **URL shape (D13).** `https://<APP_BASE_URL>/code-link/<flow>#<code>`, `flow` in `verify | reset | email-change`. The code is in the fragment, so it never reaches the server, logs, link scanners or Referer. The token is never in the link.
- **Building the link (D29).** New template variable `link` on the three code emails. New config `APP_BASE_URL` (public web origin), validated like `AVATAR_PUBLIC_BASE_URL`, required outside development, default `http://localhost:5173` in development, staging value committed in `wrangler.jsonc` `vars`. No new module: `verificationEmail`, `passwordResetEmail` and `emailChangeCodeEmail` each take the base and build their own link inline. Templates, `SampleValues` and the template test are updated.
- **Association files (D15).** Served by the Worker: `/.well-known/*` is added to `run_worker_first` in both blocks, with two Hono routes returning `application/json`. Constants live in one API file: iOS appID `6ER5525RHJ.com.harness.app`, Android package `com.harness.app` with a TODO placeholder SHA-256 fingerprint. App Links do not verify until it is filled; Android then opens the staging web.
- **Web relay (D16).** `BroadcastChannel` `harness-code-link`: the new tab posts `{flow, code}`; a tab with a pending flow of the same kind prefills and replies `ack`; the new tab waits 500 ms, `ack` shows the sent-to-other-tab notice, otherwise the fallback.
- **Click tracking (D18).** The code emails are sent with Mailjet click tracking disabled, so the link is not rewritten through a redirect domain that would break universal links and App Links.
- **Client handling (D26).** Clients type incoming links like their routes: a root `Link` with `auth(AuthLink)` (`verifyEmail`, `resetPassword`) and `app(AppLink)` (`confirmEmail`), each carrying the code, so `Link` can carry other links later. Each client converts the URL to a `Link` at its entry point (only `/code-link/(verify|reset|email-change)` with exactly 6 digits in the fragment; anything else is ignored); only `Link` travels after that. No new repository: an `AuthLink` goes to `AuthRepository` and an `AppLink` to `UserRepository`, which hold the pending flows. A link matching the pending flow publishes its code, which the active code screen sets (sanitized as today). Otherwise the root screen of the current flow (log in signed out, home signed in) pops to root and shows the notice: "Open this link on the device where you asked for the code, or type the code there." FR translations where the project has them.
- **iOS (D19, D32).** Parsing with `pointfreeco/swift-url-routing` (0.7.x): a `linkRouter` (`OneOf`) composing the nested `authLinkRouter` and `appLinkRouter`, one `Route` per case, each matching Path `code-link` + its flow and a Fragment of exactly 6 digits, as in the SwiftRouting demo; swift-parsing, swift-collections and swift-issue-reporting come in transitively; `URLRequestData(url:)` carries the fragment (tested). `.onOpenURL` sits on the `HarnessApp` window, present from the first frame; the URL is kept until `RootViewModel` opens it and hands the `Link` to `AuthRepository` or `UserRepository`, which keep it until read, so a link that cold-launches the app is not lost. `LogInViewModel` and `SignedInViewModel` handle it for the life of the view model, whatever screen is on top (D30, D31). A new flow starting or ending clears a kept link. The Associated Domains entitlement (`applinks:harness-staging.kevinbudain.fr`) is not shipped yet: the signing team has no paid membership, and a device build carrying it fails to sign. Adding it back is listed in [known issues](../../known-issues.md).
- **Android (D28).** `intent-filter` `autoVerify` (VIEW, BROWSABLE, DEFAULT) for `https://harness-staging.kevinbudain.fr` `pathPrefix /code-link/` on `MainActivity`, `launchMode singleTop`. `MainActivity` converts the Intent data with a pure-Kotlin `Link.parse` (`java.net.URI`, no `android.net.Uri`, for JUnit) in `onCreate` and `onNewIntent` and hands it to `AuthRepository` or `UserRepository`; `LogInViewModel` and `SignedInViewModel` observe a link that matched no pending flow, pop to root and show the notice. `RootViewModel` is untouched.
- **Where the link lands (D30, D31).** On iOS and Android: a link matching a pending flow whose code screen is shown fills it; one whose code screen is no longer shown (the User went back) pushes that code screen again, prefilled. A link of another flow, or with no flow pending, shows the notice on the current code screen when one is shown, so the pending flow stays intact (leaving Confirm email would cancel the email change, [ADR-0023](0023-edit-email-and-password.md)); with no code screen shown, the root screen pops to root and shows it. A `/code-link/` URL with a malformed code takes the same no-match path. On web, the pending tab navigates to its code page if needed and acks once the page holds the code.
- **Web (D23).** The page converts the URL to a `Link` (`services/link.ts`). New route `/code-link/<flow>`, always allowed by the guard; its page reads `location.hash`, clears it with `replaceState`, posts on the BroadcastChannel; `ack` shows the sent-to-other-tab notice, otherwise the fallback. Pending tabs listen in `SessionProvider` and expose `incomingCode`, which the three code pages apply.
- **Test seams (D17).** Existing ones only: API service tests with the fake mailer plus a route test for `/.well-known`; web page tests through App with a fake BroadcastChannel; iOS and Android link parser unit tests (pure Kotlin) and view model tests with existing mocks. Real OS link opening is checked manually.

## Rationale

Removes copying the code with no new token model: the link carries only the code the User could type, so it adds no secret. Auto-verify would make the URL a bearer credential (mail scanner prefetch, history) and is rejected. Relaying on web keeps the token in memory.

## Alternatives Considered

- Magic link or auto sign-in: rejected, bearer URL and new token model.
- Cross-device link carrying the token: rejected for now (D4).

## Consequences

- Reverses the "no link" parts of ADR-0022 (D6) and ADR-0024 (D3); amended in place.
- The email templates gain a link variable (see [ADR-0026](0026-email-sending-via-mailjet-send-api-and-templates.md) history), and the iOS, Android and web clients and a hosted association setup are needed.
- iOS gains the `swift-url-routing` dependency; its Associated Domains entitlement waits for a paid membership (see [known issues](../../known-issues.md)); the Android SHA-256 fingerprint is a placeholder until filled, and the Associated Domains capability is an owner step.
- Staging web hosts `/.well-known/*` through the Worker ([ADR-0027](0027-staging-on-cloudflare-workers.md)).

## History

| Date | Change |
|---|---|
| 2026-12-08 | Created (product and functional decisions D1-D5, D7-D9) |
| 2026-12-08 | Technical design recorded (D13-D23): URL shape, `APP_BASE_URL`, Worker-served association files, BroadcastChannel relay, click tracking off, per-platform handling |
| 2026-12-08 | Clients type links as `Link` / `AuthLink` / `AppLink`, mirroring the routes (D24) |
| 2026-12-08 | No link module or repository: API builders build their own link (D29), links go to the repositories holding the pending flows (D26), iOS handles them on the root screens with SwiftRouting's deeplink pattern (D27), Android from `MainActivity` through the repositories (D28) |
| 2026-12-08 | Review round 1: iOS catches links in `RootScreen` (D32); matching links reopen the code screen (D30); links of another flow leave a shown code screen in place (D31) |
| 2026-12-08 | Review round 2: iOS catches links on the `HarnessApp` window and routes them whatever screen is on top; a kept link is cleared when a flow starts or ends |
| 2026-12-12 | iOS ships without the Associated Domains entitlement until the signing team has a paid membership; restoring it is in [known issues](../../known-issues.md) |
