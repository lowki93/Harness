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

  test("renders the danger variant", () => {
    render(<Button variant="danger">Delete account</Button>)

    expect(screen.getByRole("button", { name: "Delete account" })).toHaveAttribute("data-variant", "danger")
  })

  test("renders the danger-link variant", () => {
    render(<Button variant="danger-link">Remove photo</Button>)

    expect(screen.getByRole("button", { name: "Remove photo" })).toHaveAttribute("data-variant", "danger-link")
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

  test("is aria-disabled yet focusable and not natively disabled when incomplete", () => {
    render(<Button incomplete>Log in</Button>)

    const button = screen.getByRole("button", { name: "Log in" })
    button.focus()
    expect(button).toHaveAttribute("aria-disabled", "true")
    expect(button).toBeEnabled()
    expect(button).toHaveFocus()
    expect(button).toHaveAttribute("aria-busy", "false")
  })

  test("lets an incomplete submit button's click reach the form", () => {
    const onSubmit = vi.fn((event: { preventDefault: () => void }) => event.preventDefault())
    render(
      <form onSubmit={onSubmit}>
        <Button type="submit" incomplete>
          Log in
        </Button>
      </form>,
    )

    fireEvent.click(screen.getByRole("button", { name: "Log in" }))

    expect(onSubmit).toHaveBeenCalledTimes(1)
  })

  test("does not call onClick of an incomplete button", () => {
    const onClick = vi.fn()
    render(<Button incomplete onClick={onClick}>Go</Button>)

    fireEvent.click(screen.getByRole("button", { name: "Go" }))

    expect(onClick).not.toHaveBeenCalled()
  })

  test("keeps blocking the form submit while loading", () => {
    const onSubmit = vi.fn()
    render(
      <form onSubmit={onSubmit}>
        <Button type="submit" loading incomplete>
          Log in
        </Button>
      </form>,
    )

    fireEvent.click(screen.getByRole("button", { name: "Log in" }))

    expect(onSubmit).not.toHaveBeenCalled()
  })
})
