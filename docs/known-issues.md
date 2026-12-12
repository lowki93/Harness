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

### iOS: Associated Domains not enabled

- **Where**: the Apple Developer portal; the app side is done (`apps/ios/Harness/Harness.entitlements` holds `applinks:harness-staging.kevinbudain.fr`).
- **Effect**: iOS does not hand the link to the app, so it opens in Safari. A device build with the entitlement cannot be signed without it.
- **Needs**: a paid Apple Developer Program membership; the free Personal Team does not offer Associated Domains.
- **Fix**:
  1. Enable the Associated Domains capability on the App ID `com.harness.app`, then regenerate the provisioning profile.
  2. Check that the Team ID in `apple-app-site-association` (`6ER5525RHJ`, in `apps/api/src/well-known.ts`) matches the Team ID on the Membership page; fix it there if not. Xcode's signing settings locally picked team `3LBE9NZPCG`, which does not match: whichever team holds the paid membership is the one to use.

### Device check pending

Once either platform is set up, check on a device: a link that launches the closed app, and a link of another flow while a code screen is shown (AC12 of the work item, decisions D30 and D31 in ADR-0031).
