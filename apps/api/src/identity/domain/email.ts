// The one email normalisation of the identity context: sign-up, log in and the request schemas all use it.
export const normaliseEmail = (email: string) => email.trim().toLowerCase()
