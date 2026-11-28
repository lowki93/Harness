# 0015 - Mobile token storage and Android dependencies

**Status:** Accepted
**Date:** 2026-11-28

## Context

Mobile clients keep the session token ([0014](0014-auth-mechanism-and-contract.md)) and Android needs state holders and JSON decoding for three screens (D21, D22).

## Decision

- iOS: token in the Keychain (Security framework), `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`.
- Android: token encrypted with AES-GCM by an Android Keystore key, stored in SharedPreferences (`allowBackup` already false). `security-crypto` is deprecated.
- The email stays in plain storage beside the token, for the instant launch screen.
- Android adds `lifecycle-viewmodel-compose` and `kotlinx-serialization` (plugin and json) to the version catalog. Navigation is a state-driven `when(screen)`; no `navigation-compose`.

## Rationale

Platform secure storage with no new dependency. ViewModel survives rotation; `org.json` is stubbed in JVM unit tests; three screens need no navigation library.

## Consequences

- Keystore usage is hand-written on Android.
- Adding screens later may justify revisiting navigation.

## History

| Date | Change |
|---|---|
| 2026-11-28 | Created |
