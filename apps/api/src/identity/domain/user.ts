export interface User {
  readonly id: string
  readonly email: string
}

export interface UserWithPasswordHash extends User {
  readonly passwordHash: string
  // False until the email address is confirmed by code (D23).
  readonly verified: boolean
}
