import type { Env, Hono } from "hono"

// Lets the OS open the apps from the code links (ADR-0031). Plain routes: kept out of the OpenAPI document (D15).
const appleAppSiteAssociation = {
  applinks: {
    details: [{ appIDs: ["6ER5525RHJ.com.harness.app"], components: [{ "/": "/code-link/*" }] }],
  },
}

const assetLinks = [
  {
    relation: ["delegate_permission/common.handle_all_urls"],
    target: {
      namespace: "android_app",
      package_name: "com.harness.app",
      // TODO: replace with the SHA-256 fingerprint of the release signing certificate (docs/known-issues.md).
      sha256_cert_fingerprints: ["TODO:REPLACE_WITH_RELEASE_SHA256_CERT_FINGERPRINT"],
    },
  },
]

export const registerWellKnown = <E extends Env>(app: Hono<E>) => {
  app.get("/.well-known/apple-app-site-association", (context) => context.json(appleAppSiteAssociation))
  app.get("/.well-known/assetlinks.json", (context) => context.json(assetLinks))
}
