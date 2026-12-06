const HARNESS_IOS = /^Harness-iOS\/\S+ \((iPhone|iPad)\)/
const HARNESS_ANDROID = /^Harness-Android\/\S+/

// Order matters: Edge and Opera also say Chrome, Chrome also says Safari.
const browsers: readonly (readonly [string, RegExp])[] = [
  ["Edge", /\b(Edg|EdgA|EdgiOS|Edge)\//],
  ["Opera", /\b(OPR|OPT|Opera)\//],
  ["Firefox", /\b(Firefox|FxiOS)\//],
  ["Chrome", /\b(Chrome|CriOS)\//],
  ["Safari", /\bSafari\//],
]

// Order matters: iOS user agents say "like Mac OS X", Android ones say Linux.
const systems: readonly (readonly [string, RegExp])[] = [
  ["iPadOS", /\biPad\b/],
  ["iOS", /\b(iPhone|iPod)\b/],
  ["Android", /\bAndroid\b/],
  ["ChromeOS", /\bCrOS\b/],
  ["Windows", /\bWindows\b/],
  ["macOS", /\bMacintosh\b|\bMac OS X\b/],
  ["Linux", /\bLinux\b|\bX11\b/],
]

const firstMatch = (table: readonly (readonly [string, RegExp])[], userAgent: string) =>
  table.find(([, pattern]) => pattern.test(userAgent))?.[0]

// A short, human label for the device that opened a session. Only this label is stored: never the raw User-Agent.
export const deviceLabel = (userAgent: string | undefined): string | null => {
  if (userAgent === undefined) return null
  const ios = HARNESS_IOS.exec(userAgent)
  if (ios !== null) return `Harness app on ${ios[1]}`
  if (HARNESS_ANDROID.test(userAgent)) return "Harness app on Android"
  const browser = firstMatch(browsers, userAgent)
  const system = firstMatch(systems, userAgent)
  if (browser !== undefined && system !== undefined) return `${browser} on ${system}`
  return browser ?? system ?? null
}
