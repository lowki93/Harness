import { fireEvent, render, screen, within } from "@testing-library/react"
import { describe, expect, test, vi } from "vitest"
import { PasskeyRow } from "../../../src/components/content/PasskeyRow"

// Local noon keeps the date on the same calendar day whatever the time zone of the machine.
const localDay = (month: number, day: number) => new Date(2026, month - 1, day, 12).toISOString()

const renderRow = (props: Partial<Parameters<typeof PasskeyRow>[0]> = {}) => {
  const onRemove = vi.fn()
  render(
    <ul>
      <PasskeyRow name="Chrome on macOS" createdAt={localDay(12, 6)} lastUsedAt={null} onRemove={onRemove} {...props} />
    </ul>,
  )
  return onRemove
}

describe("PasskeyRow", () => {
  test("shows the name, the day it was added and that it was never used", () => {
    renderRow()

    const row = screen.getByRole("listitem")
    expect(within(row).getByText("Chrome on macOS")).toBeInTheDocument()
    expect(row).toHaveTextContent("Added Dec 6, 2026 · Never used")
  })

  test("shows the day of the last use", () => {
    renderRow({ lastUsedAt: localDay(12, 9) })

    expect(screen.getByRole("listitem")).toHaveTextContent("Added Dec 6, 2026 · Last used Dec 9, 2026")
  })

  test("offers a Remove button that names its passkey and calls back", () => {
    const onRemove = renderRow()

    fireEvent.click(screen.getByRole("button", { name: "Remove Chrome on macOS" }))

    expect(onRemove).toHaveBeenCalledOnce()
  })

  test("styles Remove as a danger link", () => {
    renderRow()

    expect(screen.getByRole("button", { name: "Remove Chrome on macOS" })).toHaveAttribute("data-variant", "danger-link")
  })
})
