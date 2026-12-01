# 0015 - Mobile token storage and Android dependencies

**Status:** Accepted
**Date:** 2026-11-28

## Context

Mobile clients keep the session token ([0014](0014-auth-mechanism-and-contract.md)) and Android needs state holders and JSON decoding for three screens (D21, D22).

## Decision

- iOS: token in the Keychain through the KeychainAccess package (4.2.2+), accessibility `afterFirstUnlockThisDeviceOnly`, no iCloud sync. A missing item reads as signed out; a read error is surfaced and never wipes the session.
- Android: token encrypted with AES-GCM by an Android Keystore key, stored in SharedPreferences (`allowBackup` already false). `security-crypto` is deprecated.
- The email stays in plain storage beside the token, for the instant launch screen.
- Android adds `lifecycle-viewmodel-compose` and `kotlinx-serialization` (plugin and json) to the version catalog. Navigation is a state-driven `when(screen)`; no `navigation-compose`.

## Rationale

Platform secure storage. On iOS, KeychainAccess (D44) replaces hand-written Security framework code and tells a missing item from a read error, so a transient error never wipes the session; Android keeps the Keystore with no new dependency. ViewModel survives rotation; `org.json` is stubbed in JVM unit tests; three screens need no navigation library.

## Consequences

- Keystore usage is hand-written on Android.
- Adding screens later may justify revisiting navigation.

## History

| Date | Change |
|---|---|
| 2026-11-28 | Created |
| 2026-11-30 | iOS storage moved to KeychainAccess; read errors no longer clear the session (D44, supersedes D21) |
| 2026-11-30 | iOS session storage is an actor and the token provider of the API client, which attaches the Bearer token per endpoint (D48, D49; see [0017](0017-ios-app-layout.md)) |
| 2026-12-01 | Android session storage serialises access with a `Mutex`, publishes the session state and is the API client's token provider; a decrypt error falls back to the stored email and never wipes the session (D61; see [0018](0018-android-app-layout.md)) |
