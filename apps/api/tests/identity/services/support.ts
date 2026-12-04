import { SessionResponse, VerificationRequiredResponse } from "../../../src/identity/routes/auth-routes"
import type { Mailer, MailMessage } from "../../../src/shared/mailer"
import { createInMemoryRepositories } from "../fakes/in-memory-repositories"
import { createAccountService } from "../../../src/identity/services/account-service"
import { createSessionService } from "../../../src/identity/services/session-service"
import { createUserService } from "../../../src/identity/services/user-service"
import { createVerificationSendThrottle } from "../../../src/identity/services/throttle"
import { createVerificationService } from "../../../src/identity/services/verification-service"

export const DAY = 24 * 60 * 60 * 1000
export const start = new Date("2026-01-01T00:00:00Z")

// Services over in-memory repositories, a recording mailer and a clock the test moves.
export const setup = () => {
  let current = start
  const repositories = createInMemoryRepositories()
  const recording = createRecordingMailer()
  const now = () => current
  const sendThrottle = createVerificationSendThrottle(now)
  const verification = createVerificationService({
    users: repositories.userRepository,
    verifications: repositories.emailVerificationRepository,
    mailer: recording.mailer,
    now,
    sendThrottle,
  })
  const sessionService = createSessionService({
    users: repositories.userRepository,
    sessions: repositories.sessionRepository,
    verification,
    now,
  })
  const userService = createUserService({ users: repositories.userRepository, verification, now })
  const accountService = createAccountService({
    users: repositories.userRepository,
    sessions: repositories.sessionRepository,
    emailChanges: repositories.emailChangeRepository,
    mailer: recording.mailer,
    now,
    sendThrottle,
  })
  return {
    ...repositories,
    now,
    mailer: recording.mailer,
    accountService,
    sessionService,
    userService,
    verification,
    sent: recording.sent,
    sentTo: recording.sentTo,
    // Signs up, reads the code from the email and verifies: the result opens a session.
    signUpAndVerify: async (input: { email: string; password: string } = credentials) => {
      const signedUp = await userService.signUp({ ...input, source })
      if (!signedUp.ok) throw new Error(`sign-up failed: ${signedUp.code}`)
      const code = codeFrom(recording.sentTo(signedUp.email).at(-1))
      const verified = await sessionService.verify({ verificationToken: signedUp.verificationToken, code })
      if (!verified.ok) throw new Error(`verify failed: ${verified.code}`)
      return verified
    },
    advance: (milliseconds: number) => {
      current = new Date(current.getTime() + milliseconds)
    },
  }
}

export const credentials = { email: "ada@example.com", password: "correct horse" }
export const source = "203.0.113.7"

// A mailer that keeps every message, so a test reads the code of the latest one (D22). `receive` of the shared fake
// answers the first message only.
export const createRecordingMailer = () => {
  const sent: MailMessage[] = []
  const mailer: Mailer = {
    send: async (message) => {
      sent.push(message)
      return { ok: true }
    },
  }
  return { mailer, sent, sentTo: (recipient: string) => sent.filter((message) => message.to === recipient) }
}

export const codeFrom = (message: MailMessage | undefined) => /\b(\d{6})\b/.exec(message?.text ?? "")?.[1] ?? ""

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
