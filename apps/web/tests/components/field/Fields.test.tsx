import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, test, vi } from "vitest"
import { FieldError } from "../../../src/components/field/FieldError"
import { FieldHint } from "../../../src/components/field/FieldHint"
import { SelectField } from "../../../src/components/field/SelectField"
import { TextAreaField } from "../../../src/components/field/TextAreaField"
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

describe("TextField datetime-local and placeholder", () => {
  test("renders a datetime-local input with a placeholder", () => {
    render(<TextField id="start" label="Start" type="datetime-local" autoComplete="off" value="2026-12-17T09:30" onChange={() => {}} placeholder="h:mm:ss" />)

    expect(screen.getByLabelText("Start")).toHaveAttribute("type", "datetime-local")
    expect(screen.getByLabelText("Start")).toHaveAttribute("placeholder", "h:mm:ss")
  })
})

describe("SelectField", () => {
  const options = [
    { value: "Run", label: "Run" },
    { value: "Ride", label: "Ride" },
  ]

  test("labels the select, lists a prompt and the options, and reports the choice", () => {
    const onChange = vi.fn()
    render(<SelectField id="sport" label="Sport" prompt="Choose a sport" options={options} value="" onChange={onChange} />)

    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["Choose a sport", "Run", "Ride"])
    fireEvent.change(screen.getByLabelText("Sport"), { target: { value: "Ride" } })

    expect(onChange).toHaveBeenCalledWith("Ride")
  })

  test("links the error to the select and marks it invalid", () => {
    render(<SelectField id="sport" label="Sport" prompt="Choose a sport" options={options} value="" onChange={() => {}} error="Choose a sport." />)

    expect(screen.getByLabelText("Sport")).toHaveAttribute("aria-invalid", "true")
    expect(screen.getByLabelText("Sport")).toHaveAccessibleDescription("Choose a sport.")
  })
})

describe("TextAreaField", () => {
  test("labels the textarea and reports the text", () => {
    const onChange = vi.fn()
    render(<TextAreaField id="notes" label="Description" value="" onChange={onChange} />)

    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Easy pace." } })

    expect(onChange).toHaveBeenCalledWith("Easy pace.")
  })
})
