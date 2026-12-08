// Hand-written on purpose: only the Durable Object surface this app uses, so no workers-types package is needed.
export type DurableObjectId = unknown

export interface DurableObjectStub {
  readonly fetch: (request: Request) => Promise<Response>
}

export interface DurableObjectNamespace {
  readonly idFromName: (name: string) => DurableObjectId
  readonly get: (id: DurableObjectId) => DurableObjectStub
}

// The state the runtime hands to the object. The hub keeps streams in memory, so nothing is read from it.
export type DurableObjectState = object
