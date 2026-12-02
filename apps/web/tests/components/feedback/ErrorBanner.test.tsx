import { render, screen } from "@testing-library/react"
import { describe, expect, test } from "vitest"
import { ErrorBanner } from "../../../src/components/feedback/ErrorBanner"

describe("ErrorBanner", () => {
  test("announces the message as an alert", () => {
    render(<ErrorBanner>Incorrect email or password</ErrorBanner>)

    expect(screen.getByRole("alert")).toHaveTextContent("Incorrect email or password")
  })
})
