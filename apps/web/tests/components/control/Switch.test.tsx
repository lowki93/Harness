import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, test, vi } from "vitest"
import { Switch } from "../../../src/components/control/Switch"

describe("Switch", () => {
  test("is a switch named by its label and reads on when checked", () => {
    render(<Switch label="New sign-in by email" checked onChange={() => {}} />)

    expect(screen.getByRole("switch", { name: "New sign-in by email" })).toHaveAttribute("aria-checked", "true")
  })

  test("reads off when not checked", () => {
    render(<Switch label="New sign-in by push" checked={false} onChange={() => {}} />)

    expect(screen.getByRole("switch", { name: "New sign-in by push" })).toHaveAttribute("aria-checked", "false")
  })

  test("asks for the opposite value when clicked", () => {
    const onChange = vi.fn()
    render(<Switch label="New sign-in by email" checked onChange={onChange} />)

    fireEvent.click(screen.getByRole("switch"))

    expect(onChange).toHaveBeenCalledExactlyOnceWith(false)
  })

  test("does not change when disabled", () => {
    const onChange = vi.fn()
    render(<Switch label="New sign-in by email" checked={false} disabled onChange={onChange} />)

    fireEvent.click(screen.getByRole("switch"))

    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByRole("switch")).toHaveAttribute("aria-disabled", "true")
    expect(screen.getByRole("switch")).not.toBeDisabled()
  })
})
