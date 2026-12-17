import { render, screen } from "@testing-library/react"
import { describe, expect, test } from "vitest"
import { ActivityRow } from "../../../src/components/content/ActivityRow"

const activity = { id: "1", name: "Morning run", sportType: "Run", startDate: new Date(2026, 11, 17, 18, 5).toISOString(), distance: 8420, elapsedTime: 2650, private: false }

describe("ActivityRow", () => {
  test("shows the name, sport, date, km and h:mm:ss", () => {
    render(<ul><ActivityRow activity={activity} /></ul>)

    const item = screen.getByRole("listitem")
    expect(item).toHaveTextContent("Morning run")
    expect(item).toHaveTextContent("Run · Dec 17, 2026, 18:05")
    expect(item).toHaveTextContent("8.42 km · 0:44:10")
  })

  test("spaces a camel-case sport and keeps an unknown one as Strava names it", () => {
    render(
      <ul>
        <ActivityRow activity={{ ...activity, sportType: "WeightTraining" }} />
        <ActivityRow activity={{ ...activity, id: "2", sportType: "EBikeRide" }} />
      </ul>,
    )

    expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("Weight Training")
    expect(screen.getAllByRole("listitem")[1]).toHaveTextContent("E Bike Ride")
  })

  test("reads the start in the User's local time on a 24-hour clock", () => {
    render(<ul><ActivityRow activity={{ ...activity, startDate: new Date(2026, 11, 17, 7, 30).toISOString() }} /></ul>)

    expect(screen.getByRole("listitem")).toHaveTextContent("Dec 17, 2026, 07:30")
  })

  test("renders markup in the name as text", () => {
    const { container } = render(<ul><ActivityRow activity={{ ...activity, name: "<b>bold</b><script>x()</script>" }} /></ul>)

    expect(screen.getByText("<b>bold</b><script>x()</script>")).toBeInTheDocument()
    expect(container.querySelector("b, script")).toBeNull()
  })
})
