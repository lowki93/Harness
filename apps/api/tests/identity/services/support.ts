import { SessionResponse, VerificationRequiredResponse } from "../../../src/identity/routes/auth-routes"
import type { MailMessage } from "../../../src/shared/mailer"
import { createInMemoryAvatarStorage } from "../../shared/fakes/in-memory-avatar-storage"
import { createRecordingMailer } from "../../shared/fakes/recording-mailer"
import { createRecordingNotifier } from "../../shared/fakes/recording-notifier"
import { createRecordingProfileEvents } from "../../shared/fakes/recording-profile-events"
import { createInMemoryRepositories } from "../fakes/in-memory-repositories"
import { createAccountService } from "../../../src/identity/services/account-service"
import { createPasskeyService } from "../../../src/identity/services/passkey-service"
import { createPasswordCheck } from "../../../src/identity/services/password-check"
import { createFakePasskeyVerifier } from "../../shared/fakes/fake-passkey-verifier"
import { createSecondFactorService } from "../../../src/identity/services/second-factor-service"
import { createSessionService } from "../../../src/identity/services/session-service"
import { createUserService } from "../../../src/identity/services/user-service"
import { createVerificationSendThrottle } from "../../../src/identity/services/throttle"
import { createVerificationService } from "../../../src/identity/services/verification-service"

export { createRecordingMailer, createRecordingNotifier, createRecordingProfileEvents }

export const appBaseUrl = "https://harness.example.com"
export const DAY = 24 * 60 * 60 * 1000
export const start = new Date("2026-01-01T00:00:00Z")

// Services over in-memory repositories, a recording mailer and a clock the test moves.
export const setup = () => {
  let current = start
  const repositories = createInMemoryRepositories()
  const recording = createRecordingMailer()
  const profileEvents = createRecordingProfileEvents()
  const recordingNotifier = createRecordingNotifier()
  const now = () => current
  const sendThrottle = createVerificationSendThrottle(now)
  const verification = createVerificationService({
    users: repositories.userRepository,
    verifications: repositories.emailVerificationRepository,
    mailer: recording.mailer,
    now,
    appBaseUrl,
    sendThrottle,
  })
  const sessionService = createSessionService({
    users: repositories.userRepository,
    sessions: repositories.sessionRepository,
    verification,
    passkeys: repositories.passkeyRepository,
    secondFactorSteps: repositories.secondFactorRepository,
    now,
    profileEvents: profileEvents.events,
    notifier: recordingNotifier.notifier,
  })
  const userService = createUserService({ users: repositories.userRepository, verification, now })
  const avatars = createInMemoryAvatarStorage({ now })
  // One password-check throttle for every flow that asks for the current password (D11).
  const passwordCheck = createPasswordCheck({ users: repositories.userRepository, now })
  const verifier = createFakePasskeyVerifier()
  const secondFactorService = createSecondFactorService({
    users: repositories.userRepository,
    passkeys: repositories.passkeyRepository,
    steps: repositories.secondFactorRepository,
    verifier,
    sessionService,
    verification,
    mailer: recording.mailer,
    notifier: recordingNotifier.notifier,
    now,
    appBaseUrl,
  })
  const passkeyService = createPasskeyService({
    passkeys: repositories.passkeyRepository,
    registrations: repositories.passkeyRegistrationRepository,
    verifier,
    passwordCheck,
    mailer: recording.mailer,
    now,
    appBaseUrl,
  })
  // Background tasks the service started, so a test can wait for them like the Worker's waitUntil does.
  const backgroundTasks: Promise<unknown>[] = []
  const accountService = createAccountService({
    users: repositories.userRepository,
    sessions: repositories.sessionRepository,
    emailChanges: repositories.emailChangeRepository,
    passwordCheck,
    mailer: recording.mailer,
    now,
    appBaseUrl,
    sendThrottle,
    profileEvents: profileEvents.events,
    avatarStorage: avatars.storage,
    background: (task) => void backgroundTasks.push(task),
  })
  // Signs up, reads the code from the email and verifies: the result opens a session.
  const signUpAndVerify = async (input: { email: string; password: string } = credentials) => {
    const signedUp = await userService.signUp({ ...input, source })
    if (!signedUp.ok) throw new Error(`sign-up failed: ${signedUp.code}`)
    const code = codeFrom(recording.sentTo(signedUp.email).at(-1))
    const verified = await sessionService.verify({ verificationToken: signedUp.verificationToken, code })
    if (!verified.ok) throw new Error(`verify failed: ${verified.code}`)
    return verified
  }
  return {
    ...repositories,
    now,
    avatars,
    profileEvents,
    notifier: recordingNotifier.notifier,
    signedInNotices: recordingNotifier.signedIn,
    loggedOutNotices: recordingNotifier.loggedOut,
    backgroundTasks,
    settleBackground: async () => void (await Promise.all(backgroundTasks)),
    mailer: recording.mailer,
    accountService,
    passkeyService,
    secondFactorService,
    passwordCheck,
    verifier,
    sessionService,
    userService,
    verification,
    sent: recording.sent,
    sentTo: recording.sentTo,
    // Signs up, reads the code from the email and verifies: the result opens a session.
    signUpAndVerify,
    // Signs up and verifies, then gives the User one passkey straight in the repository (the management routes are T1's).
    signUpWithPasskey: async (input: { email: string; password: string } = credentials) => {
      const verified = await signUpAndVerify(input)
      const authenticated = await sessionService.authenticate(verified.token)
      if (!authenticated.ok) throw new Error("no session after sign-up")
      const passkey = await repositories.passkeyRepository.create({
        userId: authenticated.session.userId,
        credentialId: passkeyCredentialId,
        publicKey: "cHVibGljLWtleQ",
        counter: 4,
        transports: ["internal"],
        name: "Chrome on macOS",
        now: current,
      })
      if (passkey === "credential_taken") throw new Error("credential taken")
      return { userId: authenticated.session.userId, passkey }
    },
    advance: (milliseconds: number) => {
      current = new Date(current.getTime() + milliseconds)
    },
  }
}

export const passkeyCredentialId = "credential-1"
export const credentials = { email: "ada@example.com", password: "correct horse" }
export const source = "203.0.113.7"

export const codeFrom = (message: MailMessage | undefined) =>
  message !== undefined && "code" in message.variables ? message.variables.code : ""

interface Requester {
  readonly request: (path: string, init: RequestInit) => Response | Promise<Response>
}

export const postJson = (app: Requester, path: string, body: unknown) =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  })

// Signs up over HTTP, reads the code from the latest email and verifies: answers the 200 session body.
export const signUpVerified = async (
  app: Requester,
  recording: ReturnType<typeof createRecordingMailer>,
  email = "ada@example.com",
  password = "correct horse",
) => {
  const signedUp = await postJson(app, "/v1/auth/sign-up", { email, password })
  const { verificationToken } = VerificationRequiredResponse.parse(await signedUp.json())
  const verified = await postJson(app, "/v1/auth/verify", {
    verificationToken,
    code: codeFrom(recording.sentTo(email).at(-1)),
  })
  return SessionResponse.parse(await verified.json())
}
