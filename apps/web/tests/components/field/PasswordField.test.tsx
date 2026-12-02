import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, test, vi } from "vitest"
import { PasswordField } from "../../../src/components/field/PasswordField"

const renderField = (label = "Password", error?: string) =>
  render(<PasswordField id="pw" label={label} autoComplete="new-password" value="secret" onChange={() => {}} error={error} />)

describe("PasswordField", () => {
  test("masks the password by default", () => {
    renderField()

    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "password")
  })

  test("the eye button shows then hides the password", () => {
    renderField()

    fireEvent.click(screen.getByRole("button", { name: "Show password" }))
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "text")

    fireEvent.click(screen.getByRole("button", { name: "Hide password" }))
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "password")
  })

  test("names the eye button after the field label", () => {
    renderField("Confirm password")

    expect(screen.getByRole("button", { name: "Show confirm password" })).toBeInTheDocument()
  })

  test("links the error to the input", () => {
    renderField("Password", "Too short")

    const input = screen.getByLabelText("Password")
    expect(input).toHaveAttribute("aria-invalid", "true")
    expect(input).toHaveAccessibleDescription("Too short")
  })

  test("calls onBlur when the input loses focus", () => {
    const onBlur = vi.fn()
    render(<PasswordField id="pw" label="Password" autoComplete="new-password" value="" onChange={() => {}} onBlur={onBlur} />)

    fireEvent.blur(screen.getByLabelText("Password"))

    expect(onBlur).toHaveBeenCalledTimes(1)
  })
})
