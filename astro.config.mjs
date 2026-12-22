import { defineConfig } from "astro/config";
import netlify from "@astrojs/netlify";
import vercel from "@astrojs/vercel";

export default defineConfig({
  output: "server",
  adapter: process.env.VERCEL ? vercel() : netlify({ imageCDN: false }),
  // Login sessions live in the database (src/lib/auth.ts), not in Astro sessions.
  session: false,
  trailingSlash: "ignore",
  vite: {
    // sanitize-html loads ES modules with require(), which Netlify's functions refuse. Bundle it with everything it
    // requires: a package left out of this list is missing from the deployed function.
    ssr: {
      noExternal: [
        "sanitize-html", "escape-string-regexp", "is-plain-object", "launder",
        "htmlparser2", "domhandler", "domutils", "domelementtype", "dom-serializer", "entities",
        "postcss", "nanoid", "picocolors", "source-map-js", "dayjs",
      ],
    },
  },
});
