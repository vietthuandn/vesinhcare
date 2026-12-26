import { defineConfig } from "astro/config";
import netlify from "@astrojs/netlify";
import node from "@astrojs/node";
import vercel from "@astrojs/vercel";

// Set by scripts/build-hosting.mjs: a plain Node.js app for ordinary web hosting (cPanel).
const plainNode = process.env.HOSTING === "node";

export default defineConfig({
  output: "server",
  adapter: plainNode ? node({ mode: "standalone", bodySizeLimit: 25 * 1024 * 1024 })
    : process.env.VERCEL ? vercel() : netlify({ imageCDN: false }),
  // Login sessions live in the database (src/lib/auth.ts), not in Astro sessions.
  session: false,
  trailingSlash: "ignore",
  // The hosting's web server only passes on requests for its own domains, and hosting/app.cjs cleans the headers.
  security: plainNode ? { allowedDomains: [{}] } : {},
  vite: {
    // sanitize-html loads ES modules with require(), which Netlify's functions refuse. Bundle it with everything it
    // requires: a package left out of this list is missing from the deployed function.
    // Ordinary hosting gets everything bundled, so nothing has to be installed there.
    ssr: {
      noExternal: plainNode || [
        "sanitize-html", "escape-string-regexp", "is-plain-object", "launder",
        "htmlparser2", "domhandler", "domutils", "domelementtype", "dom-serializer", "entities",
        "postcss", "nanoid", "picocolors", "source-map-js", "dayjs",
      ],
    },
  },
});
