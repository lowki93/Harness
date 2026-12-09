import { vi } from "vitest"

type Listener = (event: MessageEvent) => void

// A controllable BroadcastChannel: every open instance with the same name, except the sender, receives the message.
export class FakeBroadcastChannel {
  static instances: FakeBroadcastChannel[] = []

  readonly name: string
  onmessage: Listener | null = null
  closed = false
  private readonly listeners: Listener[] = []

  constructor(name: string) {
    this.name = name
    FakeBroadcastChannel.instances.push(this)
  }

  addEventListener(_type: "message", listener: Listener) {
    this.listeners.push(listener)
  }

  removeEventListener(_type: "message", listener: Listener) {
    const index = this.listeners.indexOf(listener)
    if (index >= 0) this.listeners.splice(index, 1)
  }

  postMessage(data: unknown) {
    for (const peer of FakeBroadcastChannel.instances) {
      if (peer === this || peer.closed || peer.name !== this.name) continue
      queueMicrotask(() => {
        if (peer.closed) return
        const event = new MessageEvent("message", { data })
        peer.onmessage?.(event)
        for (const listener of [...peer.listeners]) listener(event)
      })
    }
  }

  close() {
    this.closed = true
  }
}

export const installFakeBroadcastChannel = () => {
  FakeBroadcastChannel.instances = []
  vi.stubGlobal("BroadcastChannel", FakeBroadcastChannel)
  return FakeBroadcastChannel
}

// The new tab opened from the email, played by the test: posts the link and collects the acks that come back.
export const sendLink = (link: unknown) => {
  const sender = new BroadcastChannel("harness-code-link")
  const replies: unknown[] = []
  sender.onmessage = (event: MessageEvent) => {
    if ((event.data as { type?: unknown }).type === "ack") replies.push(event.data)
  }
  sender.postMessage({ type: "link", link })
  return replies
}
