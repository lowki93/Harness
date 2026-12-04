// "2026-01-01 00:00 UTC": the notices name the moment in UTC, whatever the reader's zone.
const formatUtc = (date: Date) => `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`

// Security notice to the address in use (D10, D20). It never carries a password.
export const passwordChangedEmail = ({ to, changedAt }: { readonly to: string; readonly changedAt: Date }) => ({
  to,
  subject: "Your Harness password was changed",
  text: [
    `The password of your Harness account was changed on ${formatUtc(changedAt)}.`,
    "",
    "If this wasn't you, someone else may have access to your account. Log in and change your password again.",
  ].join("\n"),
})
