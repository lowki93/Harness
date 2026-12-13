import { render, screen } from "@testing-library/react"
import { describe, expect, test } from "vitest"
import { ProfileCard } from "../../../src/components/content/ProfileCard"

const props = { email: "ada@example.com", username: undefined, fullName: undefined, avatarUrl: undefined }

describe("ProfileCard", () => {
  test("loading shows the email under the accessible name Loading profile", () => {
    render(<ProfileCard {...props} loading />)

    expect(screen.getByRole("group", { name: "Loading profile" })).toHaveTextContent("ada@example.com")
  })

  test("loading shows an avatar circle and bars that are hidden from assistive technology and static", () => {
    const { container } = render(<ProfileCard {...props} loading />)

    expect(container.querySelector(".profile-card-placeholder")).toHaveAttribute("aria-hidden", "true")
    expect(container.querySelector("[data-shape='circle']")).toHaveClass("profile-card-placeholder")
    expect(container.querySelectorAll(".profile-card-bar[data-shape='bar'][aria-hidden='true']")).toHaveLength(2)
    expect(screen.queryByRole("img", { name: "Profile photo" })).not.toBeInTheDocument()
    expect(container.querySelector("[aria-live], [role=status], [role=alert]")).toBeNull()
  })

  test("loaded shows the name, username and initials, not the loading name", () => {
    render(<ProfileCard {...props} username="ada" fullName="Ada Lovelace" avatarUrl={null} />)

    expect(screen.getByText("Ada Lovelace")).toBeInTheDocument()
    expect(screen.getByText("@ada")).toBeInTheDocument()
    expect(screen.getByRole("img", { name: "Profile photo" })).toHaveTextContent("AL")
    expect(screen.queryByRole("group", { name: "Loading profile" })).not.toBeInTheDocument()
  })
})
