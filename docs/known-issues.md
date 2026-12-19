# Known issues

Things that are known not to work yet, why, and what fixes them. Remove an entry once it is fixed.

## Code links do not open the apps yet

The code emails carry an "Open Harness" link ([ADR-0031](tech/adr/0031-code-emails-carry-a-link-that-prefills-the-code.md)). On the web it already opens the code page with the code filled in. On iOS and Android the link opens the staging web page instead of the app until the steps below are done; the code can still be typed by hand.

### Android: release signing fingerprint missing

- **Where**: [`apps/api/src/well-known.ts`](../apps/api/src/well-known.ts) serves `assetlinks.json` with the placeholder `TODO:REPLACE_WITH_RELEASE_SHA256_CERT_FINGERPRINT`, and [`apps/api/tests/well-known.test.ts`](../apps/api/tests/well-known.test.ts) expects it.
- **Effect**: Android does not verify the App Link, so the link opens in the browser.
- **Fix**: put the SHA-256 fingerprint of the signing certificate in `sha256_cert_fingerprints` and update the test.
  - Release (Play Store): the app signing key fingerprint from Play Console, App integrity.
  - Local debug builds (optional, for testing): `keytool -list -v -keystore ~/.android/debug.keystore -alias androiddebugkey -storepass android`.
  - Both can be listed side by side.

### iOS: Associated Domains removed from the app

- **Where**: the app no longer declares the Associated Domains entitlement: it was removed so the app builds on a device with team `3LBE9NZPCG`, which does not offer the capability. The link handling itself (`linkRouter`, `.onOpenURL`) is in place and tested.
- **Effect**: iOS does not hand the link to the app, so it opens in Safari.
- **Needs**: a paid Apple Developer Program membership; the free Personal Team does not offer Associated Domains, and a device build carrying the entitlement fails to sign without it.
- **Fix**:
  1. Enable the Associated Domains capability on the App ID `com.harness.app`, then regenerate the provisioning profile.
  2. In Xcode, Harness target, Signing & Capabilities: add the Associated Domains capability with the domain `applinks:harness-staging.kevinbudain.fr`. Xcode creates `Harness/Harness.entitlements` and sets `CODE_SIGN_ENTITLEMENTS` in Debug and Release.
  3. Set the Team ID in `apple-app-site-association` (`apps/api/src/well-known.ts`, today `6ER5525RHJ`) to the paid team's ID, from the Membership page; the project signs with `3LBE9NZPCG`, which does not match.

### Device check pending

Once either platform is set up, check on a device: a link that launches the closed app, and a link of another flow while a code screen is shown (AC12 of the work item, decisions D30 and D31 in ADR-0031).

## No push notifications on iOS

Notifications ([ADR-0032](tech/adr/0032-notifications-types-channels-and-settings.md)) reach iOS in the app and by email only. iOS push needs the Push Notifications capability, which the free Personal Team does not offer, so the push switches on iOS apply to the User's Android Devices. Revisit when the project moves to a paid Apple Developer account, the same trigger as Associated Domains above.

## Android push waits for Firebase

The Android push code ships but sends nothing until the owner creates the Firebase project and provides `google-services.json` and the server service account in the GitHub `staging` environment. Everything else works without it.



## Strava accepts only its owner for now

A new Strava API application accepts only its owner as athlete until Strava raises its capacity, and its API quotas are low ([ADR-0037](tech/adr/0037-strava-integration.md) D8). Other Users cannot connect Strava until then. Revisit when other testers need to connect.

## Strava stays inert until configured

The Strava feature does nothing until the owner registers a Strava API application and sets its client ID and secret per environment (D9). Until then the Activities tab shows "Strava is not available."

## No Strava on iOS and Android

Strava ships on API and web first (D1, D6). iOS and Android have no Strava tab yet; it is a new work item once web is merged and checked on staging.

## Strava return uses a custom scheme

On iOS and Android the Strava authorization returns to the app through `harness://` ([ADR-0038](tech/adr/0038-strava-on-ios-and-android.md) D24, D25). Another installed app can claim the same scheme and catch the Strava authorization code: on Android, or on iOS when the Strava app handles the approval. Strava has no PKCE, so the code alone is not protected. The `state` check still blocks forged returns. Revisit when App Links / universal links are verified (see "Code links do not open the apps yet").

## Mobile passkeys can only be tested on staging

The mobile second factor opens the web origin in a browser sheet, and a passkey is tied to the RP ID, the hostname of `APP_BASE_URL` ([ADR-0040](tech/adr/0040-passkey-second-factor-implementation.md) D26, D30). A local `localhost` origin cannot be reached from a phone or an emulator as the same RP ID, so iOS and Android passkey log in is only testable against staging. The email code works everywhere.
