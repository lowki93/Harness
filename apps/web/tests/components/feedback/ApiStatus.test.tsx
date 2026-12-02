import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { render, screen } from "@testing-library/react"
import { describe, expect, test, vi } from "vitest"
import { ApiStatus } from "../../../src/components/feedback/ApiStatus"

const renderStatus = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <ApiStatus />
    </QueryClientProvider>,
  )
}

describe("ApiStatus", () => {
  test("shows checking while pending", () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})))
    renderStatus()

    expect(screen.getByRole("status")).toHaveTextContent("API: checking")
  })

  test("shows the status once the API answers", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ status: "ok" }), { status: 200, headers: { "content-type": "application/json" } })))
    renderStatus()

    expect(await screen.findByText("API: ok")).toBeInTheDocument()
    expect(screen.getByRole("status")).toBeInTheDocument()
  })

  test("shows unreachable when the fetch rejects", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("network"))))
    renderStatus()

    expect(await screen.findByText("API unreachable")).toBeInTheDocument()
  })
})
