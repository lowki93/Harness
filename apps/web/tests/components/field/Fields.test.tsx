import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, test, vi } from "vitest"
import { FieldError } from "../../../src/components/field/FieldError"
import { FieldHint } from "../../../src/components/field/FieldHint"
import { TextField } from "../../../src/components/field/TextField"

describe("FieldError", () => {
  test("renders the message as an alert with the given id", () => {
    render(<FieldError id="email-error">Enter a valid email address</FieldError>)

    const alert = screen.getByRole("alert")
    expect(alert).toHaveTextContent("Enter a valid email address")
    expect(alert).toHaveAttribute("id", "email-error")
  })
})

describe("FieldHint", () => {
  test("renders the helper text with the given id", () => {
    render(<FieldHint id="pw-hint">8 to 128 characters</FieldHint>)

    expect(screen.getByText("8 to 128 characters")).toHaveAttribute("id", "pw-hint")
  })
})

describe("TextField", () => {
  test("labels the input", () => {
    render(<TextField id="email" label="Email" type="email" autoComplete="email" value="" onChange={() => {}} />)

    expect(screen.getByLabelText("Email")).toHaveAttribute("type", "email")
  })

  test("marks the input invalid and linked to its error", () => {
    render(<TextField id="email" label="Email" type="email" autoComplete="email" value="" onChange={() => {}} error="Required" />)

    const input = screen.getByLabelText("Email")
    expect(input).toHaveAttribute("aria-invalid", "true")
    expect(input).toHaveAccessibleDescription("Required")
  })

  test("is not invalid without an error", () => {
    render(<TextField id="email" label="Email" type="email" autoComplete="email" value="" onChange={() => {}} />)

    expect(screen.getByLabelText("Email")).toHaveAttribute("aria-invalid", "false")
  })

  test("links a hint to the input", () => {
    render(<TextField id="name" label="Name" type="text" autoComplete="off" value="" onChange={() => {}} hint="Your name" />)

    expect(screen.getByLabelText("Name")).toHaveAccessibleDescription("Your name")
  })

  test("calls onBlur when the input loses focus", () => {
    const onBlur = vi.fn()
    render(<TextField id="email" label="Email" type="email" autoComplete="email" value="" onChange={() => {}} onBlur={onBlur} />)

    fireEvent.blur(screen.getByLabelText("Email"))

    expect(onBlur).toHaveBeenCalledTimes(1)
  })
})
