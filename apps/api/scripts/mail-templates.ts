import Mailjet from "node-mailjet"

import { parseMailjetConfig, parseMailjetCredentials } from "../src/shared/config"
import { checkTemplates, loadTemplateContents, pushTemplates, type TemplateClient } from "./mail-templates-lib"

const command = process.argv[2]
if (command !== "push" && command !== "check") {
  console.error("usage: bun scripts/mail-templates.ts <push|check>")
  process.exit(2)
}

try {
  if (command === "push") {
    const { apiKey, apiSecret } = parseMailjetCredentials(process.env)
    const client: TemplateClient = new Mailjet({ apiKey, apiSecret })
    const results = await pushTemplates(client, await loadTemplateContents())
    for (const result of results) {
      console.info("id" in result ? `${result.name} -> ${result.id}` : `${result.name} -> failed (${result.error})`)
    }
    if (results.some((result) => "error" in result)) process.exit(1)
  } else {
    const config = parseMailjetConfig(process.env)
    const client: TemplateClient = new Mailjet({ apiKey: config.apiKey, apiSecret: config.apiSecret })
    const results = await checkTemplates(client, config)
    for (const result of results) {
      console.info(result.ok ? `${result.template}: accepted` : `${result.template}: ${result.error}`)
    }
    if (results.some((result) => !result.ok)) process.exit(1)
  }
} catch (error) {
  // Only config errors arrive here (they name the variable, never its value); request failures are reported per template.
  console.error(`mail-templates ${command} failed:`, error instanceof Error ? error.message : "unknown error")
  process.exit(1)
}
