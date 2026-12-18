import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { isProfileLive, openProfileEvents } from "../../src/services/profile-events"
import { FakeEventSource, installFakeEventSource, openSources } from "../support/fake-event-source"

const ada = { email: "ada@example.com", username: "ada", fullName: "Ada Lovelace", avatarUrl: null }

const open = (random = () => 0) => {
  const onProfile = vi.fn()
  const onLiveChange = vi.fn()
  const onNotifications = vi.fn()
  const close = openProfileEvents({ onProfile, onNotifications, onLiveChange, random })
  return { onProfile, onNotifications, onLiveChange, close }
}

describe("openProfileEvents", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    installFakeEventSource()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  test("opens one source on the events route of the same origin", () => {
    open()

    expect(FakeEventSource.instances).toHaveLength(1)
    expect(new URL(FakeEventSource.instances[0]?.url ?? "").pathname).toBe("/api/v1/users/me/events")
    expect(new URL(FakeEventSource.instances[0]?.url ?? "").origin).toBe(window.location.origin)
  })

  test("hands each profile event to onProfile and reports live", () => {
    const { onProfile, onLiveChange } = open()

    FakeEventSource.instances[0]?.emitProfile(ada)

    expect(onProfile).toHaveBeenCalledWith(ada)
    expect(onLiveChange).toHaveBeenLastCalledWith(true)
    expect(isProfileLive()).toBe(true)
  })

  test("calls onNotifications on a notifications event, on the one source", () => {
    const { onNotifications, onProfile } = open()

    FakeEventSource.instances[0]?.emit("notifications", "{}")

    expect(onNotifications).toHaveBeenCalledTimes(1)
    expect(onProfile).not.toHaveBeenCalled()
    expect(FakeEventSource.instances).toHaveLength(1)
  })

  test("ignores an event it does not know", () => {
    const { onNotifications, onProfile } = open()

    FakeEventSource.instances[0]?.emit("something-else", "{}")

    expect(onNotifications).not.toHaveBeenCalled()
    expect(onProfile).not.toHaveBeenCalled()
  })

  test("ignores an event whose data is not JSON", () => {
    const { onProfile } = open()

    FakeEventSource.instances[0]?.emit("profile", "not json")

    expect(onProfile).not.toHaveBeenCalled()
  })

  test("reports not live after an error, without reopening while the browser retries by itself", () => {
    const { onLiveChange } = open()
    FakeEventSource.instances[0]?.emitProfile(ada)

    FakeEventSource.instances[0]?.fail(false)
    vi.advanceTimersByTime(60_000)

    expect(onLiveChange).toHaveBeenLastCalledWith(false)
    expect(isProfileLive()).toBe(false)
    expect(FakeEventSource.instances).toHaveLength(1)
  })

  test("reopens after a closed error with a delay doubling from 1 s to 30 s", () => {
    open()
    const delays = [1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000]

    for (const [index, delay] of delays.entries()) {
      FakeEventSource.instances[index]?.fail(true)
      vi.advanceTimersByTime(delay - 1)
      expect(FakeEventSource.instances).toHaveLength(index + 1)
      vi.advanceTimersByTime(1)
      expect(FakeEventSource.instances).toHaveLength(index + 2)
    }
  })

  test("adds jitter of up to a quarter of the delay", () => {
    open(() => 0.999)

    FakeEventSource.instances[0]?.fail(true)
    vi.advanceTimersByTime(1_249)
    expect(FakeEventSource.instances).toHaveLength(2)
  })

  test("starts the delay over once an event arrives", () => {
    open()
    FakeEventSource.instances[0]?.fail(true)
    vi.advanceTimersByTime(1_000)
    FakeEventSource.instances[1]?.fail(true)
    vi.advanceTimersByTime(2_000)

    FakeEventSource.instances[2]?.emitProfile(ada)
    FakeEventSource.instances[2]?.fail(true)
    vi.advanceTimersByTime(1_000)

    expect(FakeEventSource.instances).toHaveLength(4)
  })

  test("closes the source and cancels a pending reopen when closed", () => {
    const { close } = open()
    FakeEventSource.instances[0]?.fail(true)

    close()
    vi.advanceTimersByTime(60_000)

    expect(openSources()).toHaveLength(0)
    expect(FakeEventSource.instances).toHaveLength(1)
  })

  test("closes the open source when closed", () => {
    const { close } = open()
    FakeEventSource.instances[0]?.emitProfile(ada)

    close()

    expect(openSources()).toHaveLength(0)
    expect(isProfileLive()).toBe(false)
  })
})
