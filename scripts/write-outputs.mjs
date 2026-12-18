// Hosted builds: write amplify_outputs.json from the AMPLIFY_OUTPUTS_B64
// environment variable, so the site talks to the production backend.
// The file only holds public IDs (user pool, API URL, bucket name) that ship
// in the browser bundle anyway, but it is kept out of git to avoid mixing it
// up with the local sandbox's copy.
import { writeFileSync } from "node:fs";

const [major, minor] = process.versions.node.split(".").map(Number);
console.log(`Node ${process.versions.node}`);
if (major < 20 || (major === 20 && minor < 19) || (major === 22 && minor < 12)) {
  console.error("Vite needs Node 20.19+ or 22.12+. Set Node 22 in the hosting build settings.");
  process.exit(1);
}

const encoded = process.env.AMPLIFY_OUTPUTS_B64;
if (!encoded) {
  console.error(
    "AMPLIFY_OUTPUTS_B64 is not set. Add it under the app's environment variables (see README: Deploying).",
  );
  process.exit(1);
}

let outputs;
try {
  outputs = JSON.parse(Buffer.from(encoded, "base64").toString("utf8"));
} catch {
  console.error("AMPLIFY_OUTPUTS_B64 is not valid base64-encoded JSON.");
  process.exit(1);
}

if (!outputs.auth || !outputs.data) {
  console.error("AMPLIFY_OUTPUTS_B64 is missing the auth or data sections. Regenerate it from the prod backend.");
  process.exit(1);
}

writeFileSync("amplify_outputs.json", JSON.stringify(outputs, null, 2));
console.log(`Wrote amplify_outputs.json for ${outputs.auth.aws_region} (API ${outputs.data.url})`);
