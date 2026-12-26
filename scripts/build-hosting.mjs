// Makes hosting-build/: the whole site as one folder that ordinary Node.js hosting (cPanel) can start as it is.
// Nothing is installed or built on the hosting, whose memory limits often stop a build.
import { execFileSync } from "node:child_process";
import { cp, readFile, rm, writeFile } from "node:fs/promises";
import { build } from "vite";

const out = "hosting-build";
const { name, engines } = JSON.parse(await readFile("package.json", "utf8"));

await rm(out, { recursive: true, force: true });
execFileSync(process.execPath, ["node_modules/astro/bin/astro.mjs", "build", "--outDir", `${out}/dist`], {
  stdio: "inherit",
  env: { ...process.env, HOSTING: "node", VERCEL: "" },
});
// The database is brought up to date each time the app starts, so this needs its packages inside too.
await build({
  configFile: false,
  publicDir: false,
  logLevel: "warn",
  ssr: { noExternal: true },
  build: {
    ssr: "scripts/migrate.mjs",
    outDir: `${out}/scripts`,
    rolldownOptions: { output: { entryFileNames: "migrate.mjs" } },
  },
});
await cp("netlify/database/migrations", `${out}/netlify/database/migrations`, { recursive: true });
await cp("hosting/app.cjs", `${out}/app.cjs`);
// Some hosts always run "npm install" and "npm run build"; both have nothing to do here.
const scripts = { build: "node --version", start: "node app.cjs" };
await writeFile(`${out}/package.json`, `${JSON.stringify({ name, private: true, main: "app.cjs", engines, scripts }, null, 2)}\n`);
