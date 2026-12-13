import type { DevicesLoggedOutEvent, NewSignInEvent, Notifier } from "../../../src/shared/notifier"

// A notifier that keeps every event, so an identity test reads who was told about what (D32).
export const createRecordingNotifier = () => {
  const signedIn: NewSignInEvent[] = []
  const loggedOut: DevicesLoggedOutEvent[] = []
  const notifier: Notifier = {
    newSignIn: async (event) => {
      signedIn.push(event)
    },
    devicesLoggedOut: async (event) => {
      loggedOut.push(event)
    },
  }
  return { notifier, signedIn, loggedOut }
}
