import { fireEvent, render, screen, within } from "@testing-library/react"
import { describe, expect, test } from "vitest"
import { TopNavigation } from "../../../src/components/content/TopNavigation"

const renderNav = (props: Partial<Parameters<typeof TopNavigation>[0]> = {}) =>
  render(<TopNavigation current="settings" unreadCount={0} avatarUrl={null} initials="AL" {...props} />)

describe("TopNavigation", () => {
  test("shows Activities, Notifications and Settings as links in that order in a navigation named Main", () => {
    renderNav()

    const nav = screen.getByRole("navigation", { name: "Main" })
    expect(within(nav).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/activities", "/notifications", "/settings"])
    expect(nav).toContainElement(screen.getByRole("link", { name: "Activities" }))
    expect(nav).toContainElement(screen.getByRole("link", { name: "Notifications" }))
    expect(nav).toContainElement(screen.getByRole("link", { name: "Settings" }))
  })

  test("marks the current tab with aria-current and not the other", () => {
    renderNav({ current: "notifications" })

    expect(screen.getByRole("link", { name: "Notifications" })).toHaveAttribute("aria-current", "page")
    expect(screen.getByRole("link", { name: "Settings" })).not.toHaveAttribute("aria-current")
  })

  test("marks Activities with aria-current when on it", () => {
    renderNav({ current: "activities" })

    expect(screen.getByRole("link", { name: "Activities" })).toHaveAttribute("aria-current", "page")
    expect(screen.getByRole("link", { name: "Notifications" })).not.toHaveAttribute("aria-current")
    expect(screen.getByRole("link", { name: "Settings" })).not.toHaveAttribute("aria-current")
  })

  test("goes to /activities when the Activities tab is clicked", () => {
    window.history.replaceState(null, "", "/settings")
    renderNav()

    fireEvent.click(screen.getByRole("link", { name: "Activities" }))

    expect(window.location.pathname).toBe("/activities")
  })

  test("names the Notifications tab with the unread count when not on it", () => {
    renderNav({ current: "settings", unreadCount: 2 })

    expect(screen.getByRole("link", { name: "Notifications, 2 unread" })).toBeInTheDocument()
  })

  test("shows no count on the Notifications tab when on it", () => {
    renderNav({ current: "notifications", unreadCount: 2 })

    expect(screen.getByRole("link", { name: "Notifications" })).toBeInTheDocument()
    expect(screen.queryByText("2")).not.toBeInTheDocument()
  })

  test("shows no badge at zero", () => {
    renderNav({ unreadCount: 0 })

    expect(screen.getByRole("link", { name: "Notifications" })).toHaveTextContent(/^Notifications$/)
  })

  test("shows 99+ above 99", () => {
    renderNav({ unreadCount: 100 })

    expect(screen.getByText("99+")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Notifications, 100 unread" })).toBeInTheDocument()
  })

  test("shows the profile photo on the Settings tab", () => {
    const { container } = renderNav({ avatarUrl: "https://cdn.example.com/a.jpg" })

    expect(container.querySelector("img")).toHaveAttribute("src", "https://cdn.example.com/a.jpg")
  })

  test("shows the initials on the Settings tab when there is no photo", () => {
    renderNav({ avatarUrl: null, initials: "AL" })

    expect(screen.getByRole("link", { name: "Settings" })).toHaveTextContent("AL")
  })

  test("goes to the page in the app when a tab is clicked", () => {
    window.history.replaceState(null, "", "/settings")
    renderNav()

    fireEvent.click(screen.getByRole("link", { name: "Notifications" }))

    expect(window.location.pathname).toBe("/notifications")
  })
})
