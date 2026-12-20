---
paths:
  - "apps/ios/**"
---

# iOS Conventions

Swift and SwiftUI coding rules for the iOS app in `apps/ios/` (iOS 18, Swift 6). Cite sections as `ios/conventions §N`.

## 1) Naming

- PascalCase for types (`ContentView`, `HomeRoute`).
- lowerCamelCase for properties, methods and enum cases.
- Name by behaviour, not by implementation detail.

## 2) Access control

- `private` by default; widen to `internal` only when another file needs it.
- No `public` in the app target unless a module boundary requires it.
- Every private helper (function or computed property) of a type lives in a `private extension` of that type, below the type, never among its stored properties and public members (D54).
- No nested `switch`: match on value patterns in one flat switch, e.g. `case .httpStatus(_, "invalid_input"): .invalidInput` (D54).

## 3) Concurrency

- Swift 6 strict concurrency: fix data-race warnings, do not silence them.
- `@MainActor` on view models, routers and other UI-bound types (SwiftUI `View` is already main-actor isolated).
- Types that cross isolation boundaries are `Sendable`.
- `final class` by default; prefer `struct` and `enum` for plain values.

## 4) Doc comments

- `///` on non-obvious types and functions: say what and why, not how.
- Skip them on self-evident members.

## 5) Navigation

All app navigation uses the SwiftRouting library (https://github.com/lowki93/swift-routing).

- Routes are `Route` enums.
- Two flows, each with its own `RoutingView` and route enum: `AuthFlow` (`AuthRoute { logIn, signUp, checkEmail }`, `App/Auth/`) and `AppFlow` (`AppRoute { home, profile, …, notifications, notificationSettings }`, `App/Main/`). Signed-in and signed-out routes never share an enum (D59).
- `RootScreen` switches between the flows on `RootViewModel.state` (`SessionState`, `nil` until the first value), which follows `UserRepository.sessionStates()`. View models never navigate after log in, sign up or log out: the state change swaps the root.
- Inside a flow, `RoutingView` sits at the root of its hierarchy. `AppFlow` is the exception: it is a native tab bar (`RoutingTabView` over `AppTab { notifications, settings }`, opening on Settings, D26), one `RoutingView` per tab on the same `AppRoute` (Notifications is rooted at `.notifications`, Settings at `.home`). `AppFlowViewModel` follows the profile store for the Settings tab icon (the profile photo rendered to a `UIImage` by `TabAvatarImage`, D27, D28); the Notifications tab badge reads `NotificationsViewModel`, which `AppFlowScreen` owns and passes down the environment. View models that react to links take the optional `TabRouterModel` to bring their tab forward first.
- `Router` performs push and present.
- No raw `NavigationStack` or `NavigationLink(destination:)` for app navigation.
- The SPM package is a dependency of the app target; routes and destinations live in `App/<Flow>/` (`<Name>Route`, `<Name>Route+Destination`, `<Name>FlowScreen`).
- Check the `swift-routing` skill for the exact API (routes, `TabRouter`, deeplinks, `@Routable` macros) before writing navigation code. Do not guess signatures.

## 6) Networking

Request layers follow ADR 0009: `Endpoint` → `NetworkService` → `Repository` → `ViewModel`. The `Auth` resource is the reference implementation.

### Folder layout

The layout mirrors the owner's VoodooTest project (ADR 0017, D46). Group folders are file-system synchronised in Xcode, so a move on disk is enough.

- `App/`: `HarnessApp`, `AppDependencies` (composition root), `AppRoute`, `AppRoute+Destination`, `RootScreen` and `RootViewModel`.
- `Core/Model/`: domain models and validated value types (`Email`, `Password`: failable `init`, so an invalid value cannot exist; view models build them and show the field error on nil, D50). `Core/Extensions/`: only when an extension exists.
- `Core/Repository/`: `<Domain>Repository` and `Default<Domain>Repository`.
- `Core/Services/ModelConvertible/`: `ModelConvertible` protocol and the array conversion strategy (`.allElements`, `.dropFailingElements`).
- `Core/Services/Network/`: shared infrastructure (`Endpoint`, `HTTPMethod`, `APIConfiguration`, `HTTPSession`, `APIClient`, `TokenProvider`, `APIError`, `ErrorAPIModel`). `Core/Services/Network/<Resource>/`: `<Resource>Endpoint` enum, `<Resource>NetworkService`, `<Resource>APIModel` DTOs.
- `Core/Services/Storage/`: storage services as actors (see Storage below).
- `Design/Tokens/` (UI values: `Spacing`, `Radius`, `Typography`, `Size`, `Stroke`, `Opacity`), `Design/Style/{Button,TextField}/` (one file per style), `Design/Components/{Brand,Field,Feedback,Content}/`, `Design/Formatter/` (error models to localized text, such as `AuthErrorFormatter`).
- `Screens/<Name>/`: `<Name>Screen` and `<Name>ViewModel`, one folder per screen.
- `Resources/`: `Assets.xcassets`, `Localizable.xcstrings` (English source plus French) and any plist.

### Screens

- View models expose the error models directly (`AuthError?` for the banner, `CredentialsError?` per field; no per-screen error enums, D32), never user-facing text; formatters in `Design/Formatter` produce the localized text from the String Catalog (D52). Screen labels are catalog keys too.
- A screen's `init` takes only its view model (`<Name>Screen(viewModel:)`): no repository, no environment entry for a repository (D47).
- `AppRoute+Destination` builds each screen from `appDependencies.make<Name>ViewModel(...)`. The router comes from the stack's environment and is passed to the factory, since view models navigate through it.

### Storage

- Storage services are `actor`s (D49): `KeychainSessionStorage` owns its KeychainAccess keychain (behind the `TokenKeychain` seam) and its `UserDefaults` suite, so access is serialised. Protocol methods are `async` so actor mocks conform.
- The Keychain goes through the KeychainAccess package (D44); `load()` returns `nil` for a missing item and throws on a read error without clearing, and the repository treats that throw like a transport error.
- `KeychainSessionStorage` is also the `TokenProvider` of the API client, so there is one owner of the token.

### Endpoint

- One internal `enum` per API resource conforming to `Endpoint`, one case per call, one network folder and one network service per resource prefix: `AuthEndpoint` holds `/v1/auth/*`, `UserEndpoint` holds `/v1/users/me` only (the attributes of the signed-in user: profile, avatar, password, email, deletion; D54), `SessionEndpoint` holds `/v1/sessions/*`, `PasskeyEndpoint` holds `/v1/passkeys/*`, `NotificationEndpoint` holds `/v1/notifications/*`, `EventEndpoint` holds `/v1/events`. A new route goes in the endpoint of its prefix, never under `UserEndpoint` because it concerns the user. The 401 mapping (`AuthError(sessionError:)`) lives once in `AuthError+APIError.swift`; no network service keeps a private copy.
- `path`, `method` and `queryItems` are `switch`-based; `method`, `queryItems`, `headers` and `body` default to `.get`, `[]`, `[:]` and `nil`.
- `body` is already-encoded JSON `Data`; the client adds `Content-Type: application/json` when it is set. The Bearer token is never set by hand (D48): each endpoint declares `requiresAuthentication` (default `true`) and the client attaches the token. Public cases, such as sign-up and log-in, return `false`.

### APIClient

- `response(for _ endpoint: some Endpoint) async throws(APIError) -> APIResponse` (`data` and `statusCode`) is the requirement; use it when the status carries meaning (log in: `200` session, `202` verification required). `send(_ endpoint: some Endpoint) async throws(APIError) -> Data` is the extension that returns only the raw body on 2xx.
- When `endpoint.requiresAuthentication`, the client asks its injected `TokenProvider` and sets `Authorization: Bearer <token>`; no token means the request goes without the header and the server answers 401. A token that cannot be read fails with `.transport` and sends nothing, so an unreadable store never looks like a rejected session.
- No decoding in the client. Failures are typed `APIError`: `.invalidURL`, `.invalidResponse`, `.httpStatus(Int, code: String?)` (`code` is decoded from the `{code}` error body, nil when absent), `.transport(URLError)` (`CancellationError` maps to `.transport(URLError(.cancelled))`).

### NetworkService

- `protocol <Resource>NetworkService: Sendable` plus a `Default<Resource>NetworkService` struct with `init(apiClient:decoder:)`.
- One method per call: pick the endpoint, `send`, decode the `<X>APIModel`, map to the domain model through `ModelConvertible` (`toModel()` for one value, `toDomainModel(.allElements)` or `.dropFailingElements` for arrays).
- Returns domain types only, never DTOs. Methods use typed throws of the domain error (`throws(AuthError)`): the service maps `APIError` (flat switch in a private or shared extension) and turns decoding failures into the domain's `unexpected` case, so the repository never sees `APIError` (D56).

### DTO and domain

- `<X>APIModel` is `Decodable, Sendable`, internal, and mirrors the JSON exactly.
- Domain models are `Sendable, Hashable` value types and own their shape.
- The mapping lives on the DTO (`extension <X>APIModel: ModelConvertible`).

### Repository

- `protocol <Domain>Repository: Sendable` plus `Default<Domain>Repository`.
- Never references `APIError`: it receives domain errors from the services and keeps only business logic (session save and clear, late-verification guard).
- Auth is split in two (D57): `AuthRepository` holds the actions (`signUp` and `logIn` return an `AuthOutcome` (`signedIn` or `verificationRequired(email:)`); `logIn` saves the session on `signedIn`, `signUp` never does; `verificationRequired` keeps the `PendingVerification` in memory, read through `pendingEmail()`; `verify(code:)` saves the session and `resendVerification()` sends a new code, both throwing `.signedOut` and dropping the pending verification when its token is stale; `logOut` always clears); `UserRepository` owns the current user (`sessionStates()` from storage, whose first state falls back to the stored email on a Keychain read error; the Signed in view model takes the `User` of the signed-in state, passed down the environment by `AppFlowScreen`; `refreshCurrentUser()` via `GET /v1/users/me`, which clears the session on 401 unless it changed since the call started). One repository per business domain, each on the `NotificationRepository` pattern (`init(networkService:storage:userRepository:)`, a private `endingSessionOnRejection` that reads the storage generation and delegates a rejected session to `UserRepository.endRejectedSession`): `SessionRepository` (devices, log out of one or the others), `PasskeyRepository` (two-factor status), `NotificationRepository`. `UserRepository` keeps the user attributes and the live profile stream (`followProfileEvents`, read through `EventNetworkService`). A new domain gets its own repository, not a method on `UserRepository`. Each view model receives only the repository it needs.
- The generation guard lives in the session storage actor (`generation()`, `clear(ifGenerationIs:)`), so both repositories share it without sharing an instance. A refresh that ends the session as expired records a `SignOutReason` (in memory) that Log in reads once through `consumeSignOutReason()` (D58); `AppRoute.logIn` carries nothing.
- Aggregates one or more network and storage services behind one facade for view models, and owns business rules (dedupe, limits, caching).
- Make it an `actor` when it holds mutable state.
- A log-out calls the API first (the client adds the token), then clears local storage whatever the outcome.
- View models talk only to repositories, never to services or the `APIClient`.

### Dependency injection

- A protocol for every layer; dependencies are protocol-typed properties received through `init`.
- No DI framework. `@MainActor final class AppDependencies` is the composition root, exposed as the global `@MainActor let appDependencies = AppDependencies()`, with `make…()` factories (`make<Name>ViewModel`, repositories, services). It shares one session storage, one `AuthRepository` and one `UserRepository` (the user repository holds the in-memory sign-out reason); the storage owns the generation guard.
- It owns one shared `URLSession` (10 s request timeout, no cookie storage, no URL cache) and builds the `JSONDecoder` (`convertFromSnakeCase`, `iso8601` dates when the API needs them) injected into services.
- Only the App layer (`HarnessApp`, route destinations) reads `appDependencies`; view models, repositories and services receive their dependencies through `init`.
- The base URL comes from `APIEnvironment` through the `EnvironmentRepository` (backed by the `EnvironmentStorage` actor), exposed to the UI as `ActiveEnvironment`, and resolved per request by the client through `APIConfigurationProvider`: staging (`https://harness-staging.kevinbudain.fr/api`) by default and always in release builds; debug builds switch to dev (the ngrok tunnel `https://equal-catering-tropics.ngrok-free.dev`) with the shake-opened environment picker ([ADR 0027](../../../docs/tech/adr/0027-staging-on-cloudflare-workers.md)).

## 7) Skills to load

- Navigation or routing: `swift-routing`
- Concurrency: `swift-concurrency`
- Tests: `swift-testing-expert` and `.claude/rules/ios/testing.md`
