import { defineConfig } from "astro/config";
import netlify from "@astrojs/netlify";

export default defineConfig({
  output: "server",
  adapter: netlify({ imageCDN: false }),
  // Login sessions live in the database (src/lib/auth.ts), not in Astro sessions.
  session: false,
  trailingSlash: "ignore",
  vite: {
    // sanitize-html loads ES modules with require(), which Netlify's functions refuse. Bundling them avoids that.
    ssr: {
      noExternal: [
        "sanitize-html", "escape-string-regexp", "is-plain-object", "launder",
        "htmlparser2", "domhandler", "domutils", "domelementtype", "dom-serializer", "entities",
      ],
    },
  },
});
