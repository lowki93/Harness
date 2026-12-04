import { fireEvent, render, screen } from "@testing-library/react"
import { useState } from "react"
import { describe, expect, test } from "vitest"
import { CodeField } from "../../../src/components/field/CodeField"

const Harness = ({ error, hint, disabled }: { readonly error?: string; readonly hint?: string; readonly disabled?: boolean }) => {
  const [value, setValue] = useState("")
  return <CodeField id="code" value={value} onChange={setValue} error={error} hint={hint} disabled={disabled} />
}

const input = () => screen.getByLabelText("Verification code")
const boxes = () => Array.from(document.querySelectorAll<HTMLElement>(".code-box"))
const digits = () => boxes().map((box) => box.textContent)
const activeIndex = () => boxes().findIndex((box) => box.dataset.active === "true")

describe("CodeField", () => {
  test("renders six empty boxes with the first active once focused", () => {
    render(<Harness />)

    fireEvent.focus(input())

    expect(boxes()).toHaveLength(6)
    expect(digits()).toEqual(["", "", "", "", "", ""])
    expect(activeIndex()).toBe(0)
  })

  test("a digit fills the next box and moves the active box on", () => {
    render(<Harness />)
    fireEvent.focus(input())

    fireEvent.change(input(), { target: { value: "4" } })
    fireEvent.change(input(), { target: { value: "48" } })

    expect(digits()).toEqual(["4", "8", "", "", "", ""])
    expect(activeIndex()).toBe(2)
  })

  test("backspace moves back one box", () => {
    render(<Harness />)
    fireEvent.focus(input())
    fireEvent.change(input(), { target: { value: "482" } })

    fireEvent.change(input(), { target: { value: "48" } })

    expect(digits()).toEqual(["4", "8", "", "", "", ""])
    expect(activeIndex()).toBe(2)
  })

  test("pasting six digits fills every box", () => {
    render(<Harness />)
    fireEvent.focus(input())

    fireEvent.change(input(), { target: { value: "482971" } })

    expect(digits()).toEqual(["4", "8", "2", "9", "7", "1"])
    expect(input()).toHaveValue("482971")
    expect(activeIndex()).toBe(-1)
  })

  test("pasting a spaced code keeps its digits, and extra digits are dropped", () => {
    render(<Harness />)

    fireEvent.change(input(), { target: { value: "482 971" } })
    expect(input()).toHaveValue("482971")

    fireEvent.change(input(), { target: { value: "48297155" } })
    expect(input()).toHaveValue("482971")
  })

  test("non-digits are ignored", () => {
    render(<Harness />)

    fireEvent.change(input(), { target: { value: "4a8-b" } })

    expect(input()).toHaveValue("48")
    expect(digits()).toEqual(["4", "8", "", "", "", ""])
  })

  test("the single input offers one-time-code autofill and a numeric keypad under the name Verification code", () => {
    render(<Harness />)

    expect(screen.getAllByRole("textbox")).toHaveLength(1)
    expect(input()).toHaveAttribute("autocomplete", "one-time-code")
    expect(input()).toHaveAttribute("inputmode", "numeric")
  })

  test("hides the boxes from assistive tech", () => {
    render(<Harness />)

    expect(boxes()[0]?.closest("[aria-hidden='true']")).not.toBeNull()
  })

  test("marks the input invalid and shows the error as an alert under the boxes", () => {
    render(<Harness error="Incorrect code" />)

    expect(input()).toBeInvalid()
    expect(screen.getByRole("alert")).toHaveTextContent("Incorrect code")
    expect(input()).toHaveAccessibleDescription("Incorrect code")
    expect(boxes().every((box) => box.dataset.invalid === "true")).toBe(true)
  })

  test("describes the input with the hint and shows no alert without an error", () => {
    render(<Harness hint="Valid for 15 minutes" />)

    expect(input()).toHaveAccessibleDescription("Valid for 15 minutes")
    expect(input()).toBeValid()
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  test("replaces the hint with the error", () => {
    render(<Harness hint="Valid for 15 minutes" error="Incorrect code" />)

    expect(screen.queryByText("Valid for 15 minutes")).not.toBeInTheDocument()
    expect(input()).toHaveAccessibleDescription("Incorrect code")
  })

  test("disables the input", () => {
    render(<Harness disabled />)

    expect(input()).toBeDisabled()
  })
})
