// Checks the docs: every relative Markdown link points at an existing file, every JSON file parses.
import { existsSync, readFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { Glob } from "bun"

const roots = ["docs/**/*.md", "docs/**/*.json", "README.md", ".claude/rules/**/*.md"]
const linkPattern = /\]\(([^)\s]+)\)/g
const errors: string[] = []

for (const pattern of roots) {
  for (const file of new Glob(pattern).scanSync({ dot: true })) {
    const text = readFileSync(file, "utf8")
    if (file.endsWith(".json")) {
      try {
        JSON.parse(text)
      } catch (error) {
        errors.push(`${file}: invalid JSON (${(error as Error).message})`)
      }
      continue
    }
    for (const [, target] of text.matchAll(linkPattern)) {
      if (target === undefined || /^([a-z]+:|#)/i.test(target)) continue
      const path = decodeURIComponent(target.split("#")[0] ?? "")
      if (path !== "" && !existsSync(resolve(dirname(file), path))) {
        errors.push(`${file}: broken link ${target}`)
      }
    }
  }
}

if (errors.length > 0) {
  console.error(errors.join("\n"))
  process.exit(1)
}
console.log("docs ok")
