---
paths:
  - "apps/android/**"
---

# Android Conventions

Kotlin and Jetpack Compose coding rules for `apps/android`. Cite sections by number (for example "conventions 3").

## 1) Naming

- PascalCase for types and `@Composable` functions (`HomeScreen`, `UserRow`).
- lowerCamelCase for properties, functions and parameters.
- `UPPER_SNAKE_CASE` for `const val` and top-level constants.

## 2) Visibility

- `private` by default, `internal` when another file in the module needs it.
- `public` only for what a module boundary requires.
- Exception: classes the Android framework instantiates from the manifest (`Activity`, `Application`, `Service`, `BroadcastReceiver`) stay public.
- Kotlin classes are final by default: keep them. Use `open` or `abstract` only with a stated reason.

## 3) Threading and coroutines

- Touch UI state on the main thread only; launch UI work with `viewModelScope` or `Dispatchers.Main`.
- Run I/O on `Dispatchers.IO`, but inject the dispatcher instead of hard-coding it, so tests can replace it.

```kotlin
internal class UserRepository(private val io: CoroutineDispatcher = Dispatchers.IO) {
    suspend fun load(): User = withContext(io) { /* ... */ }
}
```

## 4) UI state

- Model UI state as an immutable `data class` (`val` properties only).
- Expose it from the `ViewModel` as `StateFlow`; keep the mutable flow `private`.

## 5) Compose

- Composables are stateless: hoist state to the caller and pass values and callbacks in.
- `Modifier` is the first optional parameter, defaulting to `Modifier`.

```kotlin
@Composable
internal fun UserRow(name: String, onClick: () -> Unit, modifier: Modifier = Modifier) { /* ... */ }
```

## 6) Documentation

- KDoc (`/** */`) on non-obvious types and functions: say why and the contract, not what the name already says.
- Public API always gets KDoc.

## 7) Dependencies

- Declare every dependency and plugin in `gradle/libs.versions.toml` and reference it through the version catalog. No inline versions in build files.

## 8) Architecture

The app follows the iOS guidelines in Kotlin idioms (ADR 0018, D61). Request layers follow ADR 0009: `Endpoint` → `NetworkService` → `Repository` → `ViewModel`. The `auth` and `user` resources are the reference implementation.

### Folder layout

Under `app/src/main/java/com/harness/app/`:

- `app/`: `HarnessApplication` (owns the one `AppDependencies`), `MainActivity`, `AppDependencies` (composition root, `LocalAppDependencies`), `RootScreen` + `RootViewModel`, and the navigation helpers (`Navigator`, `Router`, `RoutingHost`, `ViewModelStoreScope`). One folder per flow: `auth/` (`AuthRoute`, `AuthFlow`), `main/` (`AppRoute`, `NotificationsRoute`, `AppFlow`, `AppTab` with `AppTabsViewModel`).
- `core/model/`: domain models (`User`, `Session`, `SessionState`, `SignOutReason`, `AuthError`, `CredentialsError`) and validated value types (`Email`, `Password`: private constructor plus a factory returning `null`, so an invalid value cannot exist).
- `core/repository/`: `<Domain>Repository` and `Default<Domain>Repository`.
- `core/services/network/`: shared infrastructure (`Endpoint`, `HttpMethod`, `ApiConfiguration`, `HttpSession`, `UrlConnectionHttpSession`, `ApiClient`, `TokenProvider`, `ApiError`, `ErrorApiModel`, `AuthErrorMapping`: `ApiError.toAuthError()` and the single shared `ApiError.toSessionError()`, which every session-guarded network service uses; never declare a private copy). `core/services/network/<resource>/`: `<Resource>Endpoint`, `<Resource>NetworkService`, `<Resource>ApiModel` DTOs.
- `core/services/storage/`: storage services (see Storage below).
- `design/`: `tokens/` (`Color`, `Type`, `Shape`, `Spacing`, `Size`, `Radius`, `Stroke`, `Opacity`), `theme/` (`HarnessTheme`), `style/{button,focus,textfield,card}/` (defaults, focus ring, `cardBackground` / `bannerBackground` modifiers), `components/{brand,field,feedback,content,control}/` (stateless composables such as `PasswordField`), `formatter/` (error models to string resources, such as `AuthErrorFormatter`).
- `screens/<name>/`: `<Name>Screen` and `<Name>ViewModel`, one package per screen (`login`, `signup`, `checkemail`, `signedin`).
- `res/values/strings.xml` (English source) and `res/values-fr/strings.xml` (French).

### Navigation

- No navigation-compose (D22). `RootScreen` switches on `RootViewModel.state` (`SessionState?`, `null` until loaded) between `AuthFlow` and `AppFlow`; signed-in and signed-out routes never share an enum (D59).
- Routes are enums that carry no data (`AuthRoute { LogIn, SignUp, CheckEmail }`, `AppRoute { Home, ... }`). Data a screen needs comes from the state (the `User` of `SignedIn`) or a repository, never from a route.
- The signed-in `AppFlow` is a Material 3 `NavigationBar` with two tabs, Notifications then Settings, opening on Settings (D17, D26). Each tab owns a `Router` (`Router<NotificationsRoute>`, `Router<AppRoute>` for Settings), so each keeps its back stack across tab switches; only the selected tab is composed, its view models live in the router entries. `AppTabsViewModel` (a `TabSelector`) holds the selection, the unread badge (from `NotificationRepository.unreadCount`, refreshed on foreground when Notifications is not the selected tab) and the profile that `TabAvatar`, the Settings tab icon, draws (D27, D28). `SignedInViewModel` selects Settings when a link arrives. The Notifications screen reads the list and marks everything read each time it resumes (D17, D36).
- Each flow owns a `Router<R>`: a state-driven back stack whose entries own a `ViewModelStore`, cleared on pop; `RoutingHost` shows the top entry and pops on system back. Each flow sits in a `ViewModelStoreScope`, cleared when the flow leaves (not on rotation), so a new sign-out starts from fresh view models. `ScopedViewModelStores` keeps one flow store at a time: asking for a key clears every other one.
- View models that navigate receive a `Navigator<R>` (`push`, `pop`). They never navigate after log in, sign up or log out: the session state change swaps the root.
- `RootViewModel` checks the session against `/v1/users/me` only when the first loaded state is signed in (a session restored at launch), and only once per process (`UserRepository.claimLaunchCheck()`), so a re-created activity does not check again.

### Screens

- A screen composable takes only its ViewModel (`LogInScreen(viewModel)`). The flow builds it with `viewModel { dependencies.make<Name>ViewModel(...) }`.
- View models expose one immutable UI state `data class` through `StateFlow` (conventions 4), exposing the error models (`AuthError?` for the banner, `CredentialsError?` per field), never text. A UI state holding a typed password overrides `toString()` to redact it. `AuthErrorFormatter` formats both (`AuthError` with a `LogIn` / `SignUp` / `Verify` context) and returns a `StringMessage` (resource id + format args) resolved in Compose with `stringResource(message)`.
- Below the screen, composables are stateless (conventions 5). UI-only state (password visibility, focus) is remembered in the screen and passed down.
- Accessibility and UX: labelled fields, IME Next/Done, autofill `ContentType` (`Username`, `Password`, `NewPassword`), show/hide password, error lines in a polite live region, submit disabled with a progress indicator while sending, edge-to-edge insets.

### Push (D11, D19, D21, D39)

- Push is optional. `app/google-services.json` (gitignored, never committed) makes the build apply the Google services plugin; without it Firebase is not initialised and `PushAvailability.isAvailable` is false, so no token is sent and no permission card or banner shows (AC29). `firebase-messaging` is always on the classpath, behind the BOM in the version catalog.
- `core/services/push/`: `PushAvailability` (`FirebasePushAvailability`: availability and the current FCM token), `NotificationPermission` (`AndroidNotificationPermission`: the system permission, always granted below Android 13, and the remembered "asked once" flag), `PushMessage` (parses the data-only message, ignoring unknown types), `PushNotificationPresenter` (the localized notification from `NotificationFormatter`, the `account_activity` channel created in `HarnessApplication`, a tap intent with `Link.OPEN_NOTIFICATIONS_ACTION`), `PushReceiver` (what a push does: unknown type ignored; no stored session shows nothing and calls nothing; otherwise shows then refreshes the count), `HarnessMessagingService` (a thin caller: token refresh, message receipt bounded by a timeout).
- `NotificationRepository.registerPush()` sends the current token and `registerPush(token)` a refreshed one (no session, nothing sent); `AppTabsViewModel` registers each time a signed-in flow starts. `AuthRepository.logOut()` calls `unregisterPush`, then deletes the FCM token (bounded by a 5 s timeout), before the API log out; failures and the timeout are ignored and the local session is cleared anyway: the session cascade is the guarantee (AC25). A tokenless `401` never ends a session.
- A push tap reaches `MainActivity.onNewIntent` with the action; `Link.fromAction` turns it into `AppLink.OpenNotifications`, which `SignedInViewModel` answers by showing the Notifications tab. A push is shown only while a session is stored (`NotificationRepository.hasSession()`); receipt then refreshes the unread count through `NotificationRepository.refreshUnreadCount()`, which requests nothing without a session.
- The card (`PermissionCard`, on the Notifications screen) shows once while push is available and the permission is off; "Allow", the system answer or "Not now" mark it asked. The blocked banner (`BlockedBanner`, in notification settings) shows when push is available, the card was answered and the permission is still off; the switches stay editable.
- Never log an FCM token: `NotificationEndpoint.RegisterPush` is a plain class that prints no token.

### Storage

- Storage services serialise access with a `Mutex` (the Kotlin equivalent of the iOS actor) and run I/O on the injected dispatcher.
- `KeystoreSessionStorage`: token AES-GCM encrypted by `TokenCipher` (`AesGcmTokenCipher` with a `KeystoreSecretKeyProvider` key) in `SharedPreferences` behind `KeyValueStore`, email beside it (D16, D21). Generation guard (`generation()`, `save(_, ifGenerationIs)`, `clear(ifGenerationIs)`); `states()` returns a `StateFlow<SessionState?>` loaded on first call.
- Half a session reads as signed out and is removed; a token without its email is never handed out.
- A token that can never be decrypted again (`UnrecoverableTokenException`: no key in the Keystore, a bad tag (a different key), bad Base64 or truncated data) is a missing session: removed, signed out. Any other decrypt error is transient, including `UnrecoverableKeyException`, which AndroidKeyStore uses to wrap every key-read failure: it propagates from `load()` without touching the store, and `states()` falls back to the stored email so it never signs the user out (D44).
- Decryption uses `SecretKeyProvider.existingKey()` and never creates a key; only encryption creates one (`key()`).
- A failed commit on clear is remembered: `load()` and `token()` return `null` and retry the removal until a write succeeds.
- The session preferences (`session.xml`) are excluded from cloud backup and device transfer (`data_extraction_rules.xml`, `backup_rules.xml`).
- It is also the `TokenProvider` of the API client: one owner of the token.

### Endpoint

- One `sealed class` per resource implementing `Endpoint`, one case per call: `AuthEndpoint` holds `/v1/auth/*`, `UserEndpoint` holds `/v1/users/me` only (the User's attributes: profile, photo, email, password, deletion), `SessionEndpoint` holds `/v1/sessions/*`, `PasskeyEndpoint` holds `/v1/passkeys/*`, `NotificationEndpoint` holds `/v1/notifications/*` (settings and push registration included), `EventEndpoint` holds `/v1/events` (SSE, `Accept: text/event-stream`). One endpoint class and one `core/services/network/<resource>/` package per API resource prefix, never a route under another resource's prefix. Cases holding a password are plain classes (not data classes), so printing never shows it.
- `path`, `method`, `body` and `requiresAuthentication` are `when`-based; `method`, `queryItems`, `headers`, `body` and `requiresAuthentication` default to `GET`, empty, empty, `null` and `true`.
- `body` is already-encoded JSON; the client adds `Content-Type: application/json`. Never set `Authorization`: public cases return `requiresAuthentication = false` and the client adds the Bearer token to the others.

### ApiClient

- `suspend fun sendForResponse(endpoint: Endpoint): HttpResponse` (`statusCode` and `body`) is the requirement; use it when the status carries meaning (log in: `200` session, `202` verification required). `suspend fun send(endpoint: Endpoint): ByteArray` returns only the raw body on 2xx.
- For authenticated endpoints it asks its `TokenProvider` and sets `Authorization: Bearer <token>`; no token sends the request without it (the server answers 401); an unreadable token fails with `Transport` and sends nothing. A hand-set `Authorization` header is dropped.
- Failures are a typed `sealed class ApiError : Exception`: `InvalidUrl`, `HttpStatus(code, errorCode)` (`errorCode` decoded from the `{code}` body, `null` without one), `Transport(cause)`. `CancellationException` is always rethrown.
- `UrlConnectionHttpSession` is the only `HttpURLConnection` user: 10 s timeouts, headers and body, `useCaches = false`, `errorStream` on non-2xx, disconnects in `finally`, runs on the injected dispatcher.

### NetworkService

- `interface <Resource>NetworkService` plus `Default<Resource>NetworkService(apiClient: ApiClient, json: Json)`. Decoding uses kotlinx-serialization (D22, D28).
- One method per call: pick the endpoint, `send`, decode the `<X>ApiModel`, map with `toModel()`. Returns domain types only.
- Throws the domain error only: `ApiError` maps to `AuthError` in one flat `when` with guards (`is ApiError.HttpStatus if errorCode == "email_taken" ->`), no nested `when`; decoding failures become `AuthError.Unexpected`. Repositories never see `ApiError` (D56).

### DTO and domain

- `<X>ApiModel` is an immutable `@Serializable data class` that mirrors the JSON exactly; the mapping lives next to it (`internal fun <X>ApiModel.toModel(): <X>`).
- Domain models are immutable `data class`es (or value classes for validated values) and own their shape. Types holding a secret never print it.

### Repository

- `interface <Domain>Repository` plus `Default<Domain>Repository`; business rules only. One repository per business domain (`AuthRepository`, `UserRepository`, `SessionRepository`, `PasskeyRepository`, `NotificationRepository`), each with its own network service. A repository other than `UserRepository` follows `NotificationRepository`: it takes its network service, `SessionStorage` and `UserRepository`, reads the session generation before the request, and delegates a rejected session (`401`) to `UserRepository.endRejectedSession`, which clears only if the session did not change since the call started.
- `AuthRepository`: `signUp(Email, Password)`, `logIn(Email, String)` save the session with the generation read before the request (a stale response is dropped) and return an `AuthOutcome` (`SignedIn` or `VerificationRequired(email)`; `signUp` never saves a session, `VerificationRequired` keeps the `PendingVerification` in memory, exposed as `pendingVerification`); `verify(VerificationCode)` saves the session and `resendVerification()` sends a new code, both throwing `AuthError.SignedOut` and dropping the pending verification when its token is stale; `logOut()` calls the API when a session exists, then always clears, in a `finally` under `NonCancellable` so a cancelled caller still clears.
- `UserRepository`: `sessionStates()`, `refreshCurrentUser()` (401 `session_expired` clears and records `SignOutReason.SessionExpired` before the clear publishes, rolled back when nothing was cleared; other 401 clears silently; transport and read errors keep the session), `consumeSignOutReason()` (once). It also keeps the live profile events (`followProfileEvents`), read through `EventNetworkService`.
- Each view model receives only the repositories it needs; view models never talk to services or the `ApiClient`.

### Dependency injection

- An interface for every layer; dependencies are constructor parameters typed by interface. No DI framework.
- `AppDependencies(context)` is the composition root with `make…()` factories (view models, repositories, services, network). It shares one session storage, one `AuthRepository`, one `UserRepository` and one `HttpSession`, injects `Dispatchers.IO` (conventions 3) and builds the `Json` (`ignoreUnknownKeys`).
- Only the App layer (`MainActivity`, flows) reads it, through `LocalAppDependencies`.
- The base URL comes from `ApiEnvironment` through `EnvironmentStore`: `BuildConfig.STAGING_API_BASE_URL` (`https://harness-staging.kevinbudain.fr/api`) by default and always in release builds; debug builds switch to `BuildConfig.DEV_API_BASE_URL` (the ngrok tunnel) with the shake-opened environment picker ([ADR 0027](../../../docs/tech/adr/0027-staging-on-cloudflare-workers.md)).

## 9) Skills to load

- None project-specific yet.
- Writing or changing tests: `.claude/rules/android/testing.md`.
