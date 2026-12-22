// Publishes Lift Buddy to the live Firebase project: npm run deploy
//
// Checks first, so a half-ready build can't go out: the live settings exist,
// the privacy notice and terms have no placeholders left, and a Maps key is
// set (without one, parents would have to type their location as numbers).
// Then builds everything and deploys rules, indexes, functions and hosting.
// Extra arguments go to `firebase deploy`, e.g. `npm run deploy -- --only hosting`.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readLiveEnv } from "./live-env.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const args = process.argv.slice(2);
const allowNoMaps = args.includes("--allow-no-maps");
const passThrough = args.filter((a) => a !== "--allow-no-maps");

function fail(message) {
  console.error(`\nNot deploying: ${message}\n`);
  process.exit(1);
}

function run(command) {
  console.log(`\n> ${command}`);
  const result = spawnSync(command, { cwd: root, stdio: "inherit", shell: true });
  if (result.status !== 0) fail(`"${command}" failed.`);
}

let env;
try {
  env = readLiveEnv();
} catch (err) {
  fail(err.message);
}

const legal = readFileSync(new URL("../web/src/legal.ts", import.meta.url), "utf8");
const placeholders = [...legal.matchAll(/"(\[[^"\]]+\])"/g)].map((m) => m[1]);
if (placeholders.length) {
  fail(`fill in ${placeholders.join(" and ")} in web/src/legal.ts. The privacy notice must name who is responsible.`);
}

if (!env.mapsKey && !allowNoMaps) {
  fail(
    "VITE_GOOGLE_MAPS_API_KEY isn't set in web/.env.production.local, so the live site would have no map. " +
      "Add a key, or run `npm run deploy -- --allow-no-maps` to deploy anyway.",
  );
}

console.log(`Deploying to ${env.projectId} (${env.siteUrl})`);
run("npm run build");
const only = passThrough.includes("--only") ? "" : "--only firestore,functions,hosting";
run(`npx firebase deploy --project ${env.projectId} ${only} ${passThrough.join(" ")}`.trim());
console.log(`\nLive at ${env.siteUrl}`);
