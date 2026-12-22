import { defineConfig } from "astro/config";
import netlify from "@astrojs/netlify";

export default defineConfig({
  output: "server",
  adapter: netlify({ imageCDN: false }),
  // Login sessions live in the database (src/lib/auth.ts), not in Astro sessions.
  session: false,
  trailingSlash: "ignore",
});
