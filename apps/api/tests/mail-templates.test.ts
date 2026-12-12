import { describe, expect, test } from "bun:test"
import { MailTemplateVariables } from "../src/shared/mailer"

const read = (template: string, file: string) =>
  Bun.file(`${import.meta.dir}/../mail-templates/${template}/${file}`).text()

const variablesIn = (content: string) =>
  [...content.matchAll(/\{\{var:([A-Za-z0-9_]+)(?::"[^"]*")?\}\}/g)].map((match) => match[1] as string)

const unique = (values: readonly string[]) => [...new Set(values)].sort()

const codeTemplates = ["signup-code", "password-reset-code", "email-change-code"] as const

describe("code emails show the link", () => {
  for (const template of codeTemplates) {
    test(`${template}: the code stays, an Open Harness button in brand green follows it, and the text holds the raw link`, async () => {
      const html = await read(template, "body.html")
      const text = await read(template, "body.txt")
      const code = html.indexOf("{{var:code}}")
      const button = html.indexOf('href="{{var:link}}"')
      expect(code).toBeGreaterThan(-1)
      expect(button).toBeGreaterThan(code)
      expect(html).toMatch(/<a [^>]*href="\{\{var:link\}\}"[^>]*background-color:#0f6e56[^>]*>Open Harness<\/a>/)
      expect(html.indexOf("Or type the code in Harness.")).toBeGreaterThan(button)
      expect(text).toContain("{{var:code}}")
      expect(text).toContain("{{var:link}}")
    })
  }
})

describe("Mailjet templates", () => {
  for (const [template, variables] of Object.entries(MailTemplateVariables)) {
    describe(template, () => {
      const expected = [...variables].sort()

      test("has a non-empty subject, HTML body and text body", async () => {
        for (const file of ["subject.txt", "body.html", "body.txt"]) {
          expect((await read(template, file)).trim().length).toBeGreaterThan(0)
        }
      })

      test("uses only its own variables in the subject", async () => {
        expect(unique(variablesIn(await read(template, "subject.txt")))).toEqual([])
      })

      for (const file of ["body.html", "body.txt"]) {
        test(`${file} uses every variable of the template and none outside it`, async () => {
          expect(unique(variablesIn(await read(template, file)))).toEqual(expected)
        })
      }

      test("HTML is email-safe: English, no image, no external resource", async () => {
        const html = await read(template, "body.html")
        expect(html).toContain('lang="en"')
        expect(html).not.toContain("<img")
        expect(html).not.toMatch(/(?:src|href)\s*=\s*["']?https?:/i)
        expect(html).not.toMatch(/url\(\s*["']?https?:/i)
        expect(html).not.toContain("<link")
      })
    })
  }
})
