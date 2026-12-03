import { afterEach, describe, expect, spyOn, test } from "bun:test"
import { createServer, type Server, type Socket } from "node:net"

import type { MailConfig } from "../../src/shared/config"
import { createSmtpMailer } from "../../src/shared/smtp-mailer"

type Behaviour = "accept" | "reject-recipient" | "silent" | "slow"

const SlowReplyMs = 60

interface FakeSmtpServer {
  readonly port: number
  readonly connections: () => number
  readonly received: () => readonly string[]
}

const servers: Server[] = []
const sockets: Socket[] = []

const startServer = async (behaviour: Behaviour): Promise<FakeSmtpServer> => {
  let connectionCount = 0
  const received: string[] = []
  const server = createServer((socket) => {
    connectionCount += 1
    sockets.push(socket)
    socket.on("error", () => {})
    if (behaviour === "silent") return
    let inData = false
    let buffer = ""
    const reply = (text: string) => {
      if (behaviour === "slow") setTimeout(() => socket.writable && socket.write(text), SlowReplyMs)
      else socket.write(text)
    }
    socket.write("220 fake ESMTP\r\n")
    socket.on("data", (chunk) => {
      buffer += chunk.toString()
      const lines = buffer.split("\r\n")
      buffer = lines.pop() ?? ""
      for (const line of lines) {
        received.push(line)
        if (inData) {
          if (line === ".") {
            inData = false
            reply("250 queued\r\n")
          }
          continue
        }
        const command = line.slice(0, 4).toUpperCase()
        if (command === "EHLO" || command === "HELO") reply("250 fake\r\n")
        else if (command === "MAIL") reply("250 ok\r\n")
        else if (command === "RCPT") {
          const recipient = /<([^>]*)>/.exec(line)?.[1] ?? ""
          reply(
            behaviour === "reject-recipient"
              ? `550 5.1.1 <${recipient}> mailbox unavailable\r\n`
              : "250 ok\r\n",
          )
        } else if (command === "DATA") {
          inData = true
          reply("354 go\r\n")
        } else if (command === "QUIT") {
          reply("221 bye\r\n")
          socket.end()
        } else reply("502 command not implemented\r\n")
      }
    })
  })
  servers.push(server)
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const address = server.address()
  if (address === null || typeof address === "string") throw new Error("no port")
  return { port: address.port, connections: () => connectionCount, received: () => received }
}

const getFreePort = async () => {
  const server = createServer()
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const address = server.address()
  if (address === null || typeof address === "string") throw new Error("no port")
  await new Promise<void>((resolve) => server.close(() => resolve()))
  return address.port
}

const configFor = (port: number, tls: MailConfig["tls"]): MailConfig => ({
  host: "127.0.0.1",
  port,
  from: "Harness <no-reply@harness.local>",
  auth: undefined,
  tls,
})

const message = {
  to: "private.person@example.com",
  subject: "Secret subject line",
  text: "Secret body text",
}

afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.destroy()
  await Promise.all(
    servers.splice(0).map((server) => new Promise<void>((resolve) => server.close(() => resolve()))),
  )
})

describe("createSmtpMailer", () => {
  test("returns ok and logs nothing when the server accepts the message", async () => {
    const server = await startServer("accept")
    const errors = spyOn(console, "error").mockImplementation(() => {})
    const logs = spyOn(console, "log").mockImplementation(() => {})

    const result = await createSmtpMailer(configFor(server.port, "none")).send(message)

    expect(result).toEqual({ ok: true })
    expect(errors).not.toHaveBeenCalled()
    expect(logs).not.toHaveBeenCalled()
    errors.mockRestore()
    logs.mockRestore()
  })

  test("reports unreachable without throwing when the port is closed", async () => {
    const port = await getFreePort()
    const errors = spyOn(console, "error").mockImplementation(() => {})

    const result = await createSmtpMailer(configFor(port, "none")).send(message)

    expect(result).toEqual({ ok: false, reason: "unreachable" })
    errors.mockRestore()
  })

  test("reports timeout within the deadline when the server never answers", async () => {
    const server = await startServer("silent")
    const errors = spyOn(console, "error").mockImplementation(() => {})
    const started = Date.now()

    const result = await createSmtpMailer(configFor(server.port, "none"), { timeoutMs: 100 }).send(message)

    expect(result).toEqual({ ok: false, reason: "timeout" })
    expect(Date.now() - started).toBeLessThan(1000)
    errors.mockRestore()
  })

  test("cancels the send at the deadline so a slow server never receives the message", async () => {
    const server = await startServer("slow")
    const errors = spyOn(console, "error").mockImplementation(() => {})

    const result = await createSmtpMailer(configFor(server.port, "none"), { timeoutMs: 100 }).send(message)
    await new Promise((resolve) => setTimeout(resolve, 600))

    expect(result).toEqual({ ok: false, reason: "timeout" })
    expect(server.received()).not.toContain(".")
    errors.mockRestore()
  })

  test("fails and never sends MAIL FROM when TLS is required but STARTTLS is not offered", async () => {
    const server = await startServer("accept")
    const errors = spyOn(console, "error").mockImplementation(() => {})

    const result = await createSmtpMailer(configFor(server.port, "required")).send(message)

    expect(result.ok).toBe(false)
    expect(server.received().some((line) => /^MAIL FROM/i.test(line))).toBe(false)
    expect(server.received().some((line) => line.includes("Secret body text"))).toBe(false)
    errors.mockRestore()
  })

  test("reports rejected and logs one line with the reason and SMTP code only", async () => {
    const server = await startServer("reject-recipient")
    const errors = spyOn(console, "error").mockImplementation(() => {})

    const result = await createSmtpMailer(configFor(server.port, "none")).send(message)

    expect(result).toEqual({ ok: false, reason: "rejected" })
    expect(errors).toHaveBeenCalledTimes(1)
    const line = String(errors.mock.calls[0]?.[0])
    const entry = JSON.parse(line)
    expect(entry.message).toBe("mail_send_failed")
    expect(entry.reason).toBe("rejected")
    expect(entry.smtp_code).toBe("550")
    expect(line).not.toContain("private.person")
    expect(line).not.toContain("Secret subject line")
    expect(line).not.toContain("Secret body text")
    errors.mockRestore()
  })

  test("opens exactly one connection per send and does not retry", async () => {
    const server = await startServer("reject-recipient")
    const errors = spyOn(console, "error").mockImplementation(() => {})

    await createSmtpMailer(configFor(server.port, "none")).send(message)

    expect(server.connections()).toBe(1)
    errors.mockRestore()
  })
})
