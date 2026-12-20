# 0018 - Android app layout after the iOS guidelines

**Status:** Accepted
**Date:** 2026-12-01

## Context

The owner asked Android to follow the same guidelines as iOS (D61): the iOS app was laid out after the VoodooTest project ([0017](0017-ios-app-layout.md), D46-D60). Android keeps its own constraints: no navigation-compose and Keystore AES-GCM token storage ([0015](0015-mobile-token-storage-and-android-dependencies.md), D16, D22).

## Decision

**Layout.** Under `app/src/main/java/com/harness/app/`: `app/` (`HarnessApplication`, `MainActivity`, `AppDependencies`, `RootScreen` + `RootViewModel`, the navigation helpers `Navigator`/`Router`/`RoutingHost`/`ViewModelStoreScope`, and one folder per flow: `auth/` with `AuthRoute` + `AuthFlow`, `main/` with `AppRoute` + `AppFlow`), `core/model/`, `core/repository/`, `core/services/network/` (shared infrastructure, then `auth/` and `user/` with `<Resource>Endpoint`, `<Resource>NetworkService`, `<Resource>ApiModel`), `core/services/storage/`, `design/{tokens,theme,style,components,formatter}/` (`style/{button,textfield,card,focus}`, `components/{brand,control,field,feedback,content}`), `screens/<name>/` (`<Name>Screen` + `<Name>ViewModel`). Tests mirror it; mocks live in `test/.../mock/<layer>/`.

**Screens.** A screen composable takes only its ViewModel. Flows build view models with `viewModel { appDependencies.make<Name>ViewModel(...) }` (lifecycle-viewmodel-compose). `AppDependencies` is owned by `HarnessApplication` (it needs a `Context` and must outlive activities) and reaches the App layer through `LocalAppDependencies`; nothing below the App layer reads it.

**Navigation.** `RootScreen` switches on `SessionState` between `AuthFlow` and `AppFlow`. Each flow has a state-driven back stack (`Router`) whose entries own their `ViewModelStore`, cleared on pop; each flow sits in a `ViewModelStoreScope`, cleared when the flow leaves the screen (not on rotation); only one flow store exists at a time, so a flow disposed during a configuration change cannot come back with its old view models. Routes carry no data; view models never navigate after log in, sign up or log out. View models that navigate receive a `Navigator<R>`.

**Storage.** `KeystoreSessionStorage` serialises every access with a `Mutex` (the actor equivalent), keeps the generation guard, publishes a `StateFlow<SessionState?>` and is the API client's `TokenProvider`. A token that can never be decrypted again (Keystore key lost or invalidated, corrupt data) is a missing session: removed, signed out; a transient Keystore error keeps the stored-email fallback (D44). Decryption never creates a key, and the session preferences are excluded from backup and device transfer. The cipher (`TokenCipher`, AES-GCM with a Keystore key) and the preferences (`KeyValueStore`) sit behind interfaces so JVM tests use fakes.

**Request layer.** `Endpoint.requiresAuthentication` (default `true`); `DefaultApiClient` sets the Bearer header and ignores a hand-set `Authorization`; `ApiError.HttpStatus(code, errorCode)`; no HTTP cache. Network services map `ApiError` to `AuthError` in one flat `when`; repositories never see `ApiError`.

**Copy.** View models expose typed error states; `AuthErrorFormatter` maps them to string resources (`res/values` English source, `res/values-fr` French).

## Rationale

One architecture across the owner's apps, in Kotlin idioms: a `Mutex` instead of an actor, `StateFlow` instead of `AsyncStream`, `ViewModelStore`s instead of SwiftUI-owned state. Scoping view models to flows and back-stack entries gives each sign-out a fresh Log in (no stale input, the expired message read again) without navigation-compose.

## Consequences

- The navigation helpers are hand-written (about 100 lines); revisit navigation-compose if flows grow.
- `KeystoreSecretKeyProvider` and `SharedPreferencesKeyValueStore` are Android-only and not covered by JVM tests; the AES-GCM framing is tested with a software key.
- A failed `SharedPreferences` commit on clear is remembered in memory: the process never reads that session again and retries the removal on the next read. A new process (the next launch) would still restore it (`shortcut` comment in code).

## History

| Date | Change |
|---|---|
| 2026-12-01 | Created |
| 2026-12-01 | Review 27 fixes (D62): one flow store at a time, unrecoverable token reads as signed out, backup rules, failed clear remembered in memory, log out clears even when cancelled, launch check once per process |
| 2026-12-02 | Design layout (D33, D34): tokens, theme, style/{button,textfield,card,focus}, components/{brand,control,field,feedback,content} |
| 2026-12-20 | One API resource = one `core/services/network/` folder: `session/` (`SessionEndpoint`, `SessionNetworkService`, `SessionApiModel`), `passkey/` and `event/` (`/v1/events`) sit beside `auth/`, `notification/` and `user/`, which keeps profile, avatar, email, password and delete; one repository per business domain on the `NotificationRepository` pattern (own network service, 401 session ending delegated to `UserRepository.endRejectedSession`): `SessionRepository` (devices, `logOutDevice`, `logOutOtherDevices`) used by the devices view model, `PasskeyRepository` (`twoFactorStatus`) used by the security view model; `UserRepository` loses those methods and keeps `followProfileEvents` on `EventNetworkService`; same split as iOS ([0017](0017-ios-app-layout.md), D12, D16, which supersedes D12's "repositories keep their public API, screens unchanged") |
