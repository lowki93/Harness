import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { type FormEvent, useState } from "react"
import { Avatar } from "../components/content/Avatar"
import { Button } from "../components/control/Button"
import { ErrorBanner } from "../components/feedback/ErrorBanner"
import { TextField } from "../components/field/TextField"
import { apiErrorMessage, profileMessage } from "../services/messages"
import {
  initials,
  normalizeProfile,
  type ProfileError,
  type ProfileFields,
  validateFullName,
  validateUsername,
} from "../services/profile-input"
import { HttpError } from "../services/requests/errors"
import { profileKey, profileQuery, updateProfile } from "../services/requests/users"
import { followLink } from "../services/router"
import { useSession } from "../services/session"

type Field = keyof ProfileFields
type FieldErrors = Partial<Record<Field, ProfileError>>

interface Profile {
  readonly email: string
  readonly username: string | null
  readonly fullName: string | null
  readonly avatarUrl: string | null
}

const validate = ({ username, fullName }: ProfileFields): FieldErrors => {
  const usernameError = validateUsername(username)
  const fullNameError = validateFullName(fullName)
  return {
    ...(usernameError ? { username: usernameError } : {}),
    ...(fullNameError ? { fullName: fullNameError } : {}),
  }
}

const fieldsOf = (profile: Profile): ProfileFields => ({ username: profile.username ?? "", fullName: profile.fullName ?? "" })

const ProfileForm = ({ saved }: { readonly saved: Profile }) => {
  const { dropIfUnauthenticated } = useSession()
  const queryClient = useQueryClient()
  const [values, setValues] = useState(fieldsOf(saved))
  const [edited, setEdited] = useState<ReadonlySet<Field>>(new Set())
  const [shown, setShown] = useState<FieldErrors>({})
  const mutation = useMutation({
    mutationFn: updateProfile,
    onSuccess: (profile) => {
      queryClient.setQueryData(profileKey, profile)
      setValues(fieldsOf(profile))
      setEdited(new Set())
      setShown({})
    },
    onError: dropIfUnauthenticated,
  })

  const found = validate(values)
  const request = normalizeProfile(values)
  const changed = request.username !== saved.username || request.fullName !== saved.fullName

  const change = (field: Field, value: string) => {
    const updated = { ...values, [field]: value }
    setValues(updated)
    setEdited((previous) => new Set(previous).add(field))
    if (!validate(updated)[field]) setShown((previous) => ({ ...previous, [field]: undefined }))
    mutation.reset()
  }

  const blur = (field: Field) => {
    if (!edited.has(field)) return
    setShown((previous) => ({ ...previous, [field]: found[field] }))
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (mutation.isPending || !changed) return
    mutation.reset()
    // One invalid field saves neither (AC13): every invalid field shows its own error.
    if (Object.keys(found).length > 0) {
      setEdited(new Set<Field>(["username", "fullName"]))
      setShown(found)
      return
    }
    mutation.mutate(request)
  }

  const taken = mutation.error instanceof HttpError && mutation.error.code === "username_taken"
  const usernameError = () => {
    if (taken) return apiErrorMessage(mutation.error, "updateProfile")
    const error = shown.username
    return error ? profileMessage(error) : undefined
  }
  const fullNameError = shown.fullName ? profileMessage(shown.fullName) : undefined
  const bannerError = mutation.isError && !taken

  return (
    <>
      <div className="profile-photo">
        <Avatar
          size="page"
          url={saved.avatarUrl}
          initials={initials({ fullName: saved.fullName, username: saved.username, email: saved.email })}
        />
      </div>
      <form className="page-form" onSubmit={submit} noValidate>
        <TextField
          id="username"
          label="Username"
          type="text"
          autoComplete="username"
          value={values.username}
          onChange={(value) => change("username", value)}
          onBlur={() => blur("username")}
          hint="3 to 20 characters: a–z, 0–9, - and _"
          error={usernameError()}
        />
        <TextField
          id="full-name"
          label="Full name"
          type="text"
          autoComplete="name"
          value={values.fullName}
          onChange={(value) => change("fullName", value)}
          onBlur={() => blur("fullName")}
          hint="Optional, up to 50 characters"
          error={fullNameError}
        />
        {bannerError ? <ErrorBanner>{apiErrorMessage(mutation.error, "updateProfile")}</ErrorBanner> : null}
        <Button type="submit" loading={mutation.isPending} incomplete={!changed}>
          Save
        </Button>
      </form>
    </>
  )
}

export const ProfilePage = () => {
  const queryClient = useQueryClient()
  const profile = useQuery(profileQuery(queryClient))

  return (
    <section className="page">
      <a className="back-link" href="/" onClick={followLink("/")}>
        <span aria-hidden="true">‹ </span>Back
      </a>
      <h1 className="page-title">Profile</h1>
      {profile.isPending ? <p className="page-hint">Loading profile</p> : null}
      {profile.isError ? <ErrorBanner>{apiErrorMessage(profile.error, "updateProfile")}</ErrorBanner> : null}
      {profile.data ? <ProfileForm saved={profile.data} /> : null}
    </section>
  )
}
