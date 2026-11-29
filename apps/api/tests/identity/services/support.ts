import { createInMemoryRepositories } from "../fakes/in-memory-repositories"
import { createSessionService } from "../../../src/identity/services/session-service"
import { createUserService } from "../../../src/identity/services/user-service"

export const DAY = 24 * 60 * 60 * 1000
export const start = new Date("2026-01-01T00:00:00Z")

// Services over in-memory repositories and a clock the test moves.
export const setup = () => {
  let current = start
  const repositories = createInMemoryRepositories()
  const now = () => current
  const sessionService = createSessionService({
    users: repositories.userRepository,
    sessions: repositories.sessionRepository,
    now,
  })
  const userService = createUserService({ users: repositories.userRepository, sessionService, now })
  return {
    ...repositories,
    sessionService,
    userService,
    advance: (milliseconds: number) => {
      current = new Date(current.getTime() + milliseconds)
    },
  }
}

export const credentials = { email: "ada@example.com", password: "correct horse" }
export const source = "203.0.113.7"
