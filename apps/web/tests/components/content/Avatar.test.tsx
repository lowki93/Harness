import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, test } from "vitest"
import { Avatar } from "../../../src/components/content/Avatar"

describe("Avatar", () => {
  test("shows the photo as an image labelled Profile photo", () => {
    render(<Avatar size="card" url="https://cdn.example.com/a.jpg" initials="AL" />)

    const image = screen.getByRole("img", { name: "Profile photo" })
    expect(image).toHaveAttribute("src", "https://cdn.example.com/a.jpg")
  })

  test("shows the initials with the Profile photo label when there is no photo", () => {
    render(<Avatar size="card" url={null} initials="AL" />)

    expect(screen.getByRole("img", { name: "Profile photo" })).toHaveTextContent("AL")
  })

  test("falls back to the initials when the photo fails to load", () => {
    render(<Avatar size="card" url="https://cdn.example.com/a.jpg" initials="AL" />)

    fireEvent.error(screen.getByRole("img", { name: "Profile photo" }))

    expect(screen.getByRole("img", { name: "Profile photo" })).toHaveTextContent("AL")
    expect(document.querySelector("img")).toBeNull()
  })

  test("shows a spinner over the avatar while busy", () => {
    const { container } = render(<Avatar size="page" url={null} initials="AL" busy />)

    expect(container.querySelector("[data-spinner]")).not.toBeNull()
    expect(screen.getByRole("img", { name: "Profile photo" })).toHaveTextContent("AL")
  })

  test("shows no spinner when not busy", () => {
    const { container } = render(<Avatar size="page" url={null} initials="AL" />)

    expect(container.querySelector("[data-spinner]")).toBeNull()
  })
})
