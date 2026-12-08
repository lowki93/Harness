import { vi } from "vitest"

type Listener = (event: MessageEvent<string>) => void

// A controllable EventSource: tests emit named events and fail the connection with the state the browser would report.
export class FakeEventSource {
  static readonly CONNECTING = 0
  static readonly OPEN = 1
  static readonly CLOSED = 2
  static instances: FakeEventSource[] = []

  readonly url: string
  readyState: number = FakeEventSource.CONNECTING
  onerror: ((event: Event) => void) | null = null
  closed = false
  private readonly listeners = new Map<string, Listener[]>()

  constructor(url: string | URL) {
    this.url = String(url)
    FakeEventSource.instances.push(this)
  }

  addEventListener(name: string, listener: Listener) {
    this.listeners.set(name, [...(this.listeners.get(name) ?? []), listener])
  }

  close() {
    this.closed = true
    this.readyState = FakeEventSource.CLOSED
  }

  emit(name: string, data: string) {
    this.readyState = FakeEventSource.OPEN
    for (const listener of this.listeners.get(name) ?? []) listener(new MessageEvent(name, { data }))
  }

  emitProfile(profile: object) {
    this.emit("profile", JSON.stringify(profile))
  }

  // closed: the browser gave up (CLOSED); otherwise it retries by itself (CONNECTING).
  fail(closed: boolean) {
    this.readyState = closed ? FakeEventSource.CLOSED : FakeEventSource.CONNECTING
    this.onerror?.(new Event("error"))
  }
}

export const installFakeEventSource = () => {
  FakeEventSource.instances = []
  vi.stubGlobal("EventSource", FakeEventSource)
  return FakeEventSource
}

export const openSources = () => FakeEventSource.instances.filter((source) => !source.closed)
