export interface User {
  readonly id: string
  readonly email: string
}

export interface UserWithPasswordHash extends User {
  readonly passwordHash: string
}
