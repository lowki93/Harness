import type { StoredPasskey } from "../domain/passkey"

// Port for a User's passkeys. The private half never exists here: only the public key is stored.
export interface PasskeyRepository {
  // The User's passkeys, oldest first.
  readonly listByUserId: (userId: string) => Promise<readonly StoredPasskey[]>
  // "credential_taken" when another passkey already holds that credential id.
  readonly create: (input: {
    readonly userId: string
    readonly credentialId: string
    readonly publicKey: string
    readonly counter: number
    readonly transports: readonly string[]
    readonly name: string
    readonly now: Date
  }) => Promise<StoredPasskey | "credential_taken">
  // A successful assertion: stores the reported sign counter and the moment of use. The counter is recorded, never
  // enforced (D30). An unknown id changes nothing.
  readonly recordUse: (input: { readonly passkeyId: string; readonly counter: number; readonly now: Date }) => Promise<void>
  // Deletes the passkey only when it belongs to the User; answers it, or undefined when nothing went.
  readonly deleteForUser: (userId: string, passkeyId: string) => Promise<StoredPasskey | undefined>
}
