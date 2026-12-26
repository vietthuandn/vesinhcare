// Startup file for ordinary Node.js hosting (cPanel). CommonJS, because cPanel's Passenger loads it with require().
const http = require("node:http");

process.env.ASTRO_NODE_AUTOSTART = "disabled";

/** Fills in what the web server in front leaves out: the visitor's address, and that they came over HTTPS. */
function cleanHeaders(headers) {
  // Visitors can put anything at the start of this list; the last address is the one the web server added.
  const addresses = headers["x-forwarded-for"];
  if (addresses) headers["x-forwarded-for"] = addresses.split(",").pop().trim();
  if (!headers["x-forwarded-proto"] && process.env.URL) {
    headers["x-forwarded-proto"] = new URL(process.env.URL).protocol.slice(0, -1);
  }
  // The port of an inner connection, which would end up in the site's own address.
  delete headers["x-forwarded-port"];
}

async function start() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set.");
  await import("./scripts/migrate.mjs");
  const { handler } = await import("./dist/server/entry.mjs");
  http
    .createServer((request, response) => {
      cleanHeaders(request.headers);
      handler(request, response);
    })
    .listen(process.env.PORT || 3000);
}

start().catch((error) => {
  console.error("The site could not start:", error);
  process.exit(1);
});
