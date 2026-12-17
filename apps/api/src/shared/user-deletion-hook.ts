// What identity asks of other contexts when a User is deleted (D29). `prepare` runs before the delete, while what must be
// cleaned still exists; the function it returns runs in the background after a successful delete. The default does
// nothing, so identity runs without the other contexts.
export interface UserDeletionHook {
  readonly prepare: (userId: string) => Promise<() => Promise<void>>
}

// The cleanup that does nothing: the default hook, a failed `prepare` and a User with nothing to clean all answer it.
export const noCleanup = async () => {}

export const noUserDeletionHook: UserDeletionHook = { prepare: async () => noCleanup }
