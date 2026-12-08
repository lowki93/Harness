import type { Timers } from "../../../src/shared/profile-hub"

interface Entry {
  readonly id: number
  readonly callback: () => void
  readonly every: number | undefined
  due: number
}

// Timers the test moves by hand: `advance(ms)` runs everything that falls due, in order.
export const createFakeTimers = () => {
  let current = 0
  let nextId = 1
  const entries = new Map<number, Entry>()
  const add = (callback: () => void, delay: number, repeat: boolean) => {
    const id = nextId++
    entries.set(id, { id, callback, every: repeat ? delay : undefined, due: current + delay })
    return id
  }
  const remove = (handle: unknown) => void entries.delete(handle as number)
  const timers: Timers = {
    setInterval: (callback, delay) => add(callback, delay, true),
    clearInterval: remove,
    setTimeout: (callback, delay) => add(callback, delay, false),
    clearTimeout: remove,
  }
  const advance = (milliseconds: number) => {
    const target = current + milliseconds
    for (;;) {
      const next = [...entries.values()].filter((entry) => entry.due <= target).sort((a, b) => a.due - b.due || a.id - b.id)[0]
      if (next === undefined) break
      current = next.due
      if (next.every === undefined) entries.delete(next.id)
      else next.due += next.every
      next.callback()
    }
    current = target
  }
  return { timers, advance, pending: () => entries.size }
}
