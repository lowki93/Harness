package com.harness.app.app

import android.content.Context
import androidx.compose.runtime.staticCompositionLocalOf
import com.harness.app.BuildConfig
import com.harness.app.app.auth.AuthRoute
import com.harness.app.app.main.AppRoute
import com.harness.app.app.main.AppTabsViewModel
import com.harness.app.app.main.TabSelector
import com.harness.app.core.model.User
import com.harness.app.core.repository.AuthRepository
import com.harness.app.core.repository.DefaultAuthRepository
import com.harness.app.core.repository.DefaultEnvironmentRepository
import com.harness.app.core.repository.DefaultNotificationRepository
import com.harness.app.core.repository.NotificationRepository
import com.harness.app.core.repository.DefaultPasskeyRepository
import com.harness.app.core.repository.DefaultSessionRepository
import com.harness.app.core.repository.DefaultUserRepository
import com.harness.app.core.repository.PasskeyRepository
import com.harness.app.core.repository.SessionRepository
import com.harness.app.core.repository.UserRepository
import com.harness.app.core.services.network.ApiClient
import com.harness.app.core.services.network.ApiConfiguration
import com.harness.app.core.services.network.DefaultApiClient
import com.harness.app.core.services.network.HttpSession
import com.harness.app.core.services.network.UrlConnectionHttpSession
import com.harness.app.core.services.image.AndroidAvatarImageProcessor
import com.harness.app.core.services.image.AvatarImageProcessor
import com.harness.app.core.services.browser.AndroidBrowserLauncher
import com.harness.app.core.services.browser.BrowserLauncher
import com.harness.app.core.services.network.auth.AuthNetworkService
import com.harness.app.core.services.network.avatar.AvatarUploadService
import com.harness.app.core.services.network.avatar.DefaultAvatarUploadService
import com.harness.app.core.services.network.auth.DefaultAuthNetworkService
import com.harness.app.core.services.network.event.DefaultEventNetworkService
import com.harness.app.core.services.network.event.EventNetworkService
import com.harness.app.core.services.network.notification.DefaultNotificationNetworkService
import com.harness.app.core.services.network.passkey.DefaultPasskeyNetworkService
import com.harness.app.core.services.network.passkey.PasskeyNetworkService
import com.harness.app.core.services.network.session.DefaultSessionNetworkService
import com.harness.app.core.services.network.session.SessionNetworkService
import com.harness.app.core.services.network.notification.NotificationNetworkService
import com.harness.app.core.services.push.AndroidNotificationPermission
import com.harness.app.core.services.push.FirebasePushAvailability
import com.harness.app.core.services.push.NotificationPermission
import com.harness.app.core.services.push.PushAvailability
import com.harness.app.core.services.push.PushNotificationPresenter
import com.harness.app.core.services.network.user.DefaultUserNetworkService
import com.harness.app.core.services.network.user.UserNetworkService
import com.harness.app.core.services.storage.AesGcmTokenCipher
import com.harness.app.core.services.storage.EnvironmentStore
import com.harness.app.core.services.storage.KeystoreSecretKeyProvider
import com.harness.app.core.services.storage.KeystoreSessionStorage
import com.harness.app.core.services.storage.SharedPreferencesKeyValueStore
import com.harness.app.screens.changeemail.ChangeEmailViewModel
import com.harness.app.screens.changepassword.ChangePasswordViewModel
import com.harness.app.screens.checkemail.CheckEmailViewModel
import com.harness.app.screens.confirmemail.ConfirmEmailViewModel
import com.harness.app.screens.deleteuser.DeleteUserViewModel
import com.harness.app.screens.devices.DevicesViewModel
import com.harness.app.screens.environment.EnvironmentPickerViewModel
import com.harness.app.screens.forgotpassword.ForgotPasswordViewModel
import com.harness.app.screens.login.LogInViewModel
import com.harness.app.screens.notifications.NotificationsViewModel
import com.harness.app.screens.notificationsettings.NotificationSettingsViewModel
import com.harness.app.screens.resetpassword.ResetPasswordViewModel
import com.harness.app.screens.profile.ProfileViewModel
import com.harness.app.screens.secondfactor.SecondFactorViewModel
import com.harness.app.screens.security.SecurityViewModel
import com.harness.app.screens.signedin.SignedInViewModel
import com.harness.app.screens.signup.SignUpViewModel
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.serialization.json.Json

/**
 * Composition root: the only place where concrete implementations are created and wired, without any DI framework.
 * One instance per process, owned by [HarnessApplication]; only the App layer (activity, flows) reads it, through
 * [LocalAppDependencies]. View models, repositories and services receive their dependencies through their constructor.
 * Every `make…()` returns a new instance, except the shared state below.
 */
internal class AppDependencies(context: Context) {

    private val applicationContext = context.applicationContext
    private val ioDispatcher: CoroutineDispatcher = Dispatchers.IO

    /**
     * One storage for the app: the single owner of the token and the token provider of the API client (D48),
     * whose generation guard sees every save and clear (D16, D57).
     */
    private val sessionStorage by lazy {
        KeystoreSessionStorage(
            store = SharedPreferencesKeyValueStore(
                applicationContext.getSharedPreferences(SESSION_PREFERENCES, Context.MODE_PRIVATE),
            ),
            cipher = AesGcmTokenCipher(KeystoreSecretKeyProvider(SESSION_KEY_ALIAS)),
            dispatcher = ioDispatcher,
        )
    }

    /** One environment for the app: the API client reads it on every request, so a switch needs no rebuild. */
    private val environmentStore by lazy {
        EnvironmentStore(
            store = SharedPreferencesKeyValueStore(
                applicationContext.getSharedPreferences(ENVIRONMENT_PREFERENCES, Context.MODE_PRIVATE),
            ),
            isDebug = BuildConfig.DEBUG,
            dispatcher = ioDispatcher,
        )
    }
    private val environmentRepository by lazy { DefaultEnvironmentRepository(environmentStore, sessionStorage) }

    /** Shared, so connections are reused. */
    private val httpSession: HttpSession by lazy { UrlConnectionHttpSession(ioDispatcher) }

    /** One of each repository: the user repository holds the in-memory sign-out reason (D58). */
    private val authRepository by lazy {
        DefaultAuthRepository(
            makeAuthNetworkService(),
            sessionStorage,
            unregisterPush = { notificationRepository.unregisterPush() },
            deletePushToken = { makePushAvailability().deleteToken() },
            webBaseUrl = {
                environmentStore.load()
                environmentStore.current.value.webUrl
            },
        )
    }
    private val userRepository by lazy { DefaultUserRepository(makeUserNetworkService(), makeEventNetworkService(), sessionStorage, makeAvatarUploadService()) }

    /** One notification repository: the badge and the list share its unread count. */
    private val notificationRepository by lazy { DefaultNotificationRepository(makeNotificationNetworkService(), sessionStorage, userRepository, makePushAvailability()) }

    /** One session repository and one passkey repository, on the notification repository's pattern: a rejected session ends through [userRepository]. */
    private val sessionRepository by lazy { DefaultSessionRepository(makeSessionNetworkService(), sessionStorage, userRepository) }
    private val passkeyRepository by lazy { DefaultPasskeyRepository(makePasskeyNetworkService(), sessionStorage, userRepository) }

    // ViewModels

    fun makeEnvironmentPickerViewModel(): EnvironmentPickerViewModel = EnvironmentPickerViewModel(environmentRepository)

    fun makeRootViewModel(): RootViewModel = RootViewModel(makeUserRepository(), makeNotificationRepository())

    fun makeLogInViewModel(navigator: Navigator<AuthRoute>): LogInViewModel =
        LogInViewModel(makeAuthRepository(), makeUserRepository(), navigator)

    fun makeSignUpViewModel(navigator: Navigator<AuthRoute>): SignUpViewModel = SignUpViewModel(makeAuthRepository(), navigator)

    fun makeCheckEmailViewModel(navigator: Navigator<AuthRoute>): CheckEmailViewModel =
        CheckEmailViewModel(makeAuthRepository(), navigator)

    fun makeForgotPasswordViewModel(navigator: Navigator<AuthRoute>): ForgotPasswordViewModel =
        ForgotPasswordViewModel(makeAuthRepository(), navigator)

    fun makeResetPasswordViewModel(navigator: Navigator<AuthRoute>): ResetPasswordViewModel =
        ResetPasswordViewModel(makeAuthRepository(), navigator)

    fun makeSecondFactorViewModel(navigator: Navigator<AuthRoute>): SecondFactorViewModel =
        SecondFactorViewModel(makeAuthRepository(), makeBrowserLauncher(), navigator)

    fun makeAppTabsViewModel(user: User): AppTabsViewModel = AppTabsViewModel(user, makeUserRepository(), makeNotificationRepository())

    fun makeNotificationsViewModel(): NotificationsViewModel = NotificationsViewModel(makeNotificationRepository(), makePushAvailability(), makeNotificationPermission())

    fun makeNotificationSettingsViewModel(navigator: Navigator<AppRoute>): NotificationSettingsViewModel =
        NotificationSettingsViewModel(makeNotificationRepository(), navigator, makePushAvailability(), makeNotificationPermission())

    fun makeSignedInViewModel(user: User, navigator: Navigator<AppRoute>, tabs: TabSelector): SignedInViewModel =
        SignedInViewModel(user, makeAuthRepository(), makeUserRepository(), navigator, tabs)

    fun makeProfileViewModel(navigator: Navigator<AppRoute>): ProfileViewModel =
        ProfileViewModel(makeUserRepository(), makeAvatarImageProcessor(), navigator)

    fun makeChangePasswordViewModel(navigator: Navigator<AppRoute>): ChangePasswordViewModel =
        ChangePasswordViewModel(makeUserRepository(), navigator)

    fun makeChangeEmailViewModel(navigator: Navigator<AppRoute>): ChangeEmailViewModel =
        ChangeEmailViewModel(makeUserRepository(), navigator)

    fun makeConfirmEmailViewModel(navigator: Navigator<AppRoute>): ConfirmEmailViewModel =
        ConfirmEmailViewModel(makeUserRepository(), navigator)

    fun makeDeleteUserViewModel(navigator: Navigator<AppRoute>): DeleteUserViewModel =
        DeleteUserViewModel(makeUserRepository(), navigator)

    fun makeDevicesViewModel(navigator: Navigator<AppRoute>): DevicesViewModel =
        DevicesViewModel(makeSessionRepository(), navigator)

    fun makeSecurityViewModel(navigator: Navigator<AppRoute>): SecurityViewModel = SecurityViewModel(makePasskeyRepository(), navigator)

    // Repositories

    fun makeAuthRepository(): AuthRepository = authRepository

    fun makeUserRepository(): UserRepository = userRepository

    fun makeNotificationRepository(): NotificationRepository = notificationRepository

    fun makeSessionRepository(): SessionRepository = sessionRepository

    fun makePasskeyRepository(): PasskeyRepository = passkeyRepository

    // Services

    fun makeAuthNetworkService(): AuthNetworkService = DefaultAuthNetworkService(makeApiClient(), makeJson())

    fun makeUserNetworkService(): UserNetworkService = DefaultUserNetworkService(makeApiClient(), makeJson())

    fun makeNotificationNetworkService(): NotificationNetworkService = DefaultNotificationNetworkService(makeApiClient(), makeJson())

    fun makeSessionNetworkService(): SessionNetworkService = DefaultSessionNetworkService(makeApiClient(), makeJson())

    fun makePasskeyNetworkService(): PasskeyNetworkService = DefaultPasskeyNetworkService(makeApiClient(), makeJson())

    fun makeEventNetworkService(): EventNetworkService = DefaultEventNetworkService(makeApiClient(), makeJson())

    /** Push exists only when the build had `google-services.json` (D39); the same instance answers everywhere. */
    private val pushAvailability: PushAvailability by lazy { FirebasePushAvailability(applicationContext) }

    private val notificationPermission: NotificationPermission by lazy {
        AndroidNotificationPermission(
            context = applicationContext,
            store = SharedPreferencesKeyValueStore(applicationContext.getSharedPreferences(PUSH_PREFERENCES, Context.MODE_PRIVATE)),
            dispatcher = ioDispatcher,
        )
    }

    fun makePushAvailability(): PushAvailability = pushAvailability

    fun makeNotificationPermission(): NotificationPermission = notificationPermission

    fun makePushNotificationPresenter(): PushNotificationPresenter = PushNotificationPresenter(applicationContext, notificationPermission)

    fun makeBrowserLauncher(): BrowserLauncher = AndroidBrowserLauncher(applicationContext)

    fun makeAvatarUploadService(): AvatarUploadService = DefaultAvatarUploadService(httpSession)

    fun makeAvatarImageProcessor(): AvatarImageProcessor = AndroidAvatarImageProcessor(applicationContext, ioDispatcher)

    // Network

    fun makeApiConfiguration(): ApiConfiguration = ApiConfiguration {
        environmentStore.load()
        environmentStore.current.value.baseUrl
    }

    fun makeApiClient(): ApiClient = DefaultApiClient(makeApiConfiguration(), httpSession, sessionStorage, "Harness-Android/${BuildConfig.VERSION_NAME}")

    fun makeJson(): Json = Json { ignoreUnknownKeys = true }
}

/** Provided by [MainActivity] for the App layer only (flows building view models). */
internal val LocalAppDependencies = staticCompositionLocalOf<AppDependencies> {
    error("AppDependencies is provided by MainActivity")
}

private const val SESSION_PREFERENCES = "session"
private const val ENVIRONMENT_PREFERENCES = "environment"
private const val PUSH_PREFERENCES = "push"
private const val SESSION_KEY_ALIAS = "com.harness.session"
