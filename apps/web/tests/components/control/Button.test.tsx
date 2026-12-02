import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, test, vi } from "vitest"
import { Button } from "../../../src/components/control/Button"

describe("Button", () => {
  test("renders a primary button by default", () => {
    render(<Button>Log in</Button>)

    expect(screen.getByRole("button", { name: "Log in" })).toHaveAttribute("data-variant", "primary")
  })

  test("renders the secondary variant", () => {
    render(<Button variant="secondary">Log out</Button>)

    expect(screen.getByRole("button", { name: "Log out" })).toHaveAttribute("data-variant", "secondary")
  })

  test("keeps its label, is disabled and busy with a spinner while loading", () => {
    render(<Button loading>Log in</Button>)

    const button = screen.getByRole("button", { name: "Log in" })
    expect(button).toHaveAttribute("aria-disabled", "true")
    expect(button).toHaveAttribute("aria-busy", "true")
    expect(button.querySelector("[data-spinner]")).toBeInTheDocument()
  })

  test("stays focusable and ignores clicks while loading", () => {
    const onClick = vi.fn()
    render(<Button loading onClick={onClick}>Log in</Button>)

    const button = screen.getByRole("button", { name: "Log in" })
    button.focus()
    fireEvent.click(button)

    expect(button).toHaveFocus()
    expect(onClick).not.toHaveBeenCalled()
  })

  test("is enabled without a spinner when not loading", () => {
    render(<Button>Log in</Button>)

    const button = screen.getByRole("button", { name: "Log in" })
    expect(button).toBeEnabled()
    expect(button).toHaveAttribute("aria-busy", "false")
    expect(button.querySelector("[data-spinner]")).not.toBeInTheDocument()
  })

  test("defaults to a button type and accepts submit", () => {
    render(<Button type="submit">Go</Button>)

    expect(screen.getByRole("button", { name: "Go" })).toHaveAttribute("type", "submit")
  })
})
