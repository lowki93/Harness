import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { type ChangeEvent, type FormEvent, useRef, useState } from "react"
import { Avatar } from "../components/content/Avatar"
import { ConfirmDialog } from "../components/content/ConfirmDialog"
import { PageBar } from "../components/content/PageBar"
import { Button } from "../components/control/Button"
import { ErrorBanner } from "../components/feedback/ErrorBanner"
import { TextField } from "../components/field/TextField"
import { apiErrorMessage, avatarMessage, photoMessage, profileMessage } from "../services/messages"
import { type PhotoError, type PhotoUpload, validatePhoto } from "../services/photo-file"
import {
  initials,
  normalizeProfile,
  type ProfileError,
  type ProfileFields,
  validateFullName,
  validateUsername,
} from "../services/profile-input"
import { removeAvatar, uploadAvatar } from "../services/requests/avatar"
import { HttpError } from "../services/requests/errors"
import { profileKey, profileQuery, updateProfile } from "../services/requests/users"
import { followLink, navigate } from "../services/router"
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

interface PickedPhoto {
  readonly file: File
  readonly upload: PhotoUpload
}

// Change and remove the photo. The avatar switches only once the upload is confirmed (D13); any failure keeps it.
const ProfilePhoto = ({ saved }: { readonly saved: Profile }) => {
  const { dropIfUnauthenticated } = useSession()
  const queryClient = useQueryClient()
  const input = useRef<HTMLInputElement>(null)
  const [photoError, setPhotoError] = useState<PhotoError>()
  const [confirming, setConfirming] = useState(false)
  const upload = useMutation({
    mutationFn: ({ file, upload }: PickedPhoto) => uploadAvatar(file, upload),
    onSuccess: (profile) => queryClient.setQueryData(profileKey, profile),
    onError: dropIfUnauthenticated,
  })
  const remove = useMutation({
    mutationFn: removeAvatar,
    onSuccess: () => queryClient.setQueryData(profileKey, { ...saved, avatarUrl: null }),
    onError: dropIfUnauthenticated,
    onSettled: () => setConfirming(false),
  })
  const busy = upload.isPending || remove.isPending

  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (!file) return
    upload.reset()
    remove.reset()
    const checked = validatePhoto(file)
    if (typeof checked === "string") {
      setPhotoError(checked)
      return
    }
    setPhotoError(undefined)
    upload.mutate({ file, upload: checked })
  }

  const announcement = upload.isPending ? "Uploading photo…" : upload.isSuccess ? "Photo updated" : remove.isSuccess ? "Photo removed" : ""
  const failure = photoError
    ? photoMessage(photoError)
    : upload.isError
      ? avatarMessage(upload.error)
      : remove.isError
        ? avatarMessage(remove.error)
        : undefined

  return (
    <div className="profile-photo-section">
      <div className="profile-photo">
        <Avatar
          size="page"
          url={saved.avatarUrl}
          initials={initials({ fullName: saved.fullName, username: saved.username, email: saved.email })}
          busy={upload.isPending}
        />
        <div className="profile-photo-actions">
          <input ref={input} type="file" hidden accept="image/jpeg,image/png,image/webp" aria-label="Choose photo" onChange={pick} />
          <Button variant="accent-link" disabled={busy} onClick={() => input.current?.click()}>
            Change photo
          </Button>
          {saved.avatarUrl !== null ? (
            <Button variant="danger-link" disabled={busy} onClick={() => setConfirming(true)}>
              Remove photo
            </Button>
          ) : null}
        </div>
      </div>
      <p className="profile-photo-hint">JPEG, PNG or WebP, up to 5 MB</p>
      <p className="account-status" role="status">
        {announcement}
      </p>
      {failure ? <ErrorBanner>{failure}</ErrorBanner> : null}
      {upload.isError ? (
        <Button variant="secondary" onClick={() => upload.variables && upload.mutate(upload.variables)}>
          Try again
        </Button>
      ) : null}
      {confirming ? (
        <ConfirmDialog
          title="Remove photo?"
          description="Your profile will show your initials instead."
          cancelLabel="Cancel"
          confirmLabel="Remove photo"
          loading={remove.isPending}
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            upload.reset()
            remove.mutate()
          }}
        />
      ) : null}
    </div>
  )
}

const ProfileForm = ({ saved }: { readonly saved: Profile }) => {
  const { dropIfUnauthenticated } = useSession()
  const queryClient = useQueryClient()
  // Only what the user typed is kept; every other field follows the saved profile, live updates included (D9).
  const [drafts, setDrafts] = useState<Partial<ProfileFields>>({})
  const values: ProfileFields = { ...fieldsOf(saved), ...drafts }
  const [edited, setEdited] = useState<ReadonlySet<Field>>(new Set())
  const [shown, setShown] = useState<FieldErrors>({})
  const mutation = useMutation({
    mutationFn: updateProfile,
    onSuccess: (profile) => {
      queryClient.setQueryData(profileKey, profile)
      navigate("/settings")
    },
    onError: dropIfUnauthenticated,
  })

  const found = validate(values)
  const request = normalizeProfile(values)
  const changed = request.username !== saved.username || request.fullName !== saved.fullName

  const change = (field: Field, value: string) => {
    const updated = { ...values, [field]: value }
    setDrafts((previous) => ({ ...previous, [field]: value }))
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
      <ProfilePhoto saved={saved} />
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
      <PageBar title="Profile" href="/settings" onBack={followLink("/settings")} />
      {profile.isPending ? <p className="page-hint">Loading profile</p> : null}
      {profile.isError ? <ErrorBanner>{apiErrorMessage(profile.error, "updateProfile")}</ErrorBanner> : null}
      {profile.data ? <ProfileForm saved={profile.data} /> : null}
    </section>
  )
}
