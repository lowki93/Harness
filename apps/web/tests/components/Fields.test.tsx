import { render, screen } from "@testing-library/react"
import { describe, expect, test } from "vitest"
import { BrandHeader } from "../../src/components/BrandHeader"
import { FieldError } from "../../src/components/FieldError"
import { FieldHint } from "../../src/components/FieldHint"
import { Monogram } from "../../src/components/Monogram"
import { TextField } from "../../src/components/TextField"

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
})

describe("BrandHeader", () => {
  test("shows the monogram and the app name", () => {
    render(<BrandHeader />)

    expect(screen.getByText("H_")).toBeInTheDocument()
    expect(screen.getByText("Harness")).toBeInTheDocument()
  })
})

describe("Monogram", () => {
  test("is decorative", () => {
    render(<Monogram />)

    expect(screen.getByText("H_").parentElement).toHaveAttribute("aria-hidden", "true")
  })
})
