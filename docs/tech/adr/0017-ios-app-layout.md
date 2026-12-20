# 0017 - iOS app layout after VoodooTest

**Status:** Accepted
**Date:** 2026-11-30

## Context

The first iOS layout (`Network/`, `Repository/`, `Feature/Auth/`, a repository in the SwiftUI environment, the Bearer token passed to each call) did not match the owner's reference architecture, the VoodooTest project (D46-D49).

## Decision

**Layout (D46).** Under `apps/ios/Harness/`: `App/` (`HarnessApp`, `AppDependencies`, `RootScreen`, `RootViewModel`, and one folder per flow: `Auth/` and `Main/` with `<Name>Route`, `<Name>Route+Destination`, `<Name>FlowScreen`), `Core/` (`Extensions/`, `Model/`, `Repository/`, `Services/ModelConvertible/`, `Services/Network/` with one subfolder per resource, `Services/Storage/`), `Design/` (`Tokens/`, `Style/{Button,TextField,Card}`, `Components/{Brand,Field,Feedback,Content}`, `Formatter/`), `Screens/<Name>/` (`<Name>Screen`, `<Name>ViewModel`) and `Resources/`. `HarnessTests/` mirrors it, with `Fixtures/` and `Mocks/<layer>/`.

**Screens (D47).** A screen's init takes only its view model. `AppDependencies` is exposed as a global `@MainActor let appDependencies`; route destinations build view models through `make<Name>ViewModel(...)`. Nothing else reads it. The router is read from the environment by the destination and passed to the factory.

**Authentication per endpoint (D48, supersedes D35).** `Endpoint.requiresAuthentication` defaults to `true`; sign-up and log-in return `false`. `DefaultAPIClient` asks an injected `TokenProvider` and sets `Authorization: Bearer <token>`. No token: the request is sent without the header and the server answers 401. Log-out calls the API first, then clears local storage whatever the outcome.

**Storage actors (D49).** `KeychainSessionStorage` is an `actor` owning its KeychainAccess keychain (behind `TokenKeychain`) and its `UserDefaults` suite; it is the `SessionStorage` and the `TokenProvider`.

## Rationale

One reference architecture across the owner's projects. A screen with a single dependency is easy to preview and test. Per-route headers do not scale, and authenticated-by-default fails safe. Actors serialise storage access without locks.

## Consequences

- The app shares one session storage and one repository from `AppDependencies`: the repository's generation guard (late verification) needs a single instance.
- A token that cannot be read fails the call as a transport error instead of sending it without the header, so an unreadable Keychain never turns into a 401 that wipes the session.
- Log-out waits for the API call (bounded by the 10 s request timeout) before the local session goes.

## History

| Date | Change |
|---|---|
| 2026-11-30 | Created |
| 2026-11-30 | `Core/Model` also holds validated value types (`Email`, `Password`) that the repository, network service and endpoint accept instead of raw strings (D50) |
| 2026-11-30 | `Password` has only `init?(new:)` and is used by sign up only; log in sends a plain `String`; `Email` uses the API's exact zod format and never prints a password (D51, supersedes D50 for `Password`) |
| 2026-12-01 | User-facing text moves out of view models: they expose typed error states and `Design/Formatter/AuthErrorFormatter` renders them from `Resources/Localizable.xcstrings` (English and French); `AuthMessage` and `AuthError+Message` are removed (D52) |
| 2026-12-01 | `/v1/users/me` moves to `Core/Services/Network/User/` (`UserEndpoint`, `UserNetworkService`, `UserAPIModel`); `AuthEndpoint` keeps `/v1/auth/*`; error mapping uses one flat switch and private helpers sit in a `private extension` (D54) |
| 2026-12-01 | The auth and user network services map `APIError` to `AuthError` (typed throws; shared mapping in `Core/Services/Network/Auth/AuthError+APIError.swift`); the repository no longer references `APIError` (D56) |
| 2026-12-01 | `AuthRepository` (actions return nothing, save the session, log out) is split from `UserRepository` (`currentUser()`, `refreshCurrentUser()`); the late-verification generation guard moves into the session storage actor; `AppRoute.signedIn` carries no email and the expired-session notice comes from `UserRepository.consumeSignOutReason()` instead of a route value (D57, D58) |
| 2026-12-01 | `RootScreen` switches between `AuthFlow` (`AuthRoute`) and `AppFlow` (`AppRoute`) on a `SessionState` that the session storage publishes as an `AsyncStream` and `UserRepository.sessionStates()` exposes; view models no longer navigate after log in, sign up or log out (D59) |
| 2026-12-01 | Review 26 fixes: only a session restored at launch is checked against `/v1/users/me`; log in and sign up save through `save(_:ifGenerationIs:)`; the shared `URLSession` has no URL cache; `UserRepository.currentUser()` is removed, the stored-email fallback lives only in the session storage's first state, and `AppFlowScreen` passes the `User` of `.signedIn` down the environment so the `AppRoute` destination builds `SignedInViewModel(user:)` (routes stay data-free) (D60) |
| 2026-12-02 | `Design/` is grouped into `Tokens/`, `Style/{Button,TextField,Card}` and `Components/{Brand,Field,Feedback,Content}`; card chrome is a `cardBackground` / `bannerBackground` modifier applied after the caller sizes the content; log in reports empty fields as a local `CredentialsError.missingInput` |
| 2026-12-20 | One API resource = one `Core/Services/Network/` folder: `Session/` (`SessionEndpoint`, `SessionNetworkService`, `SessionAPIModel`), `Passkey/` and `Event/` (`/v1/events`) sit beside `Auth/`, `Notification/` and `User/`, which keeps profile, avatar, email, password and delete; one repository per business domain on the `NotificationRepository` pattern (own network service, 401 session ending delegated to `UserRepository.endRejectedSession`): `SessionRepository` (`devices()`, `logOutDevice(id:)`, `logOutOtherDevices()`) used by `DevicesViewModel`, `PasskeyRepository` (`twoFactorStatus()`) used by `SecurityViewModel`; `UserRepository` loses those methods and keeps `followProfileEvents` on `EventNetworkService` (D12, D16, which supersedes D12's "repositories keep their public API, screens unchanged") |
