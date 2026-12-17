// What identity asks of other contexts when a User is deleted (D29). `prepare` runs before the delete, while what must be
// cleaned still exists; the function it returns runs in the background after a successful delete. The default does
// nothing, so identity runs without the other contexts.
export interface UserDeletionHook {
  readonly prepare: (userId: string) => Promise<() => Promise<void>>
}

export const noUserDeletionHook: UserDeletionHook = { prepare: async () => async () => {} }
