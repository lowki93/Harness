export interface User {
  readonly id: string
  readonly email: string
}

export interface UserWithPasswordHash extends User {
  readonly passwordHash: string
  // False until the email address is confirmed by code (D23).
  readonly verified: boolean
}

// What the profile screens show; the avatar key is turned into a URL at the edge.
export interface UserProfile extends User {
  readonly username: string | null
  readonly fullName: string | null
  readonly avatarKey: string | null
}
