import { render, screen } from "@testing-library/react"
import { describe, expect, test } from "vitest"
import { BrandHeader } from "../../../src/components/brand/BrandHeader"
import { Monogram } from "../../../src/components/brand/Monogram"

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
