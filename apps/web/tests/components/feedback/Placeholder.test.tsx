import { render } from "@testing-library/react"
import { describe, expect, test } from "vitest"
import { Placeholder } from "../../../src/components/feedback/Placeholder"

describe("Placeholder", () => {
  test.each(["bar", "circle", "tile", "pill"] as const)("renders a %s hidden from assistive technology", (shape) => {
    const { container } = render(<Placeholder shape={shape} />)

    const block = container.firstElementChild
    expect(block).toHaveAttribute("data-shape", shape)
    expect(block).toHaveAttribute("aria-hidden", "true")
  })

  test("takes its size from the caller's class and carries no text or live region", () => {
    const { container } = render(<Placeholder shape="bar" className="caller-size" />)

    expect(container.firstElementChild).toHaveClass("caller-size")
    expect(container).toHaveTextContent("")
    expect(container.querySelector("[aria-live], [role]")).toBeNull()
  })
})
