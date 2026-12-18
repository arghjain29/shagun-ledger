// Prints the production amplify_outputs.json as minified, gzipped base64:
// the value for the hosting env var AMPLIFY_OUTPUTS_B64 (limit 4096 bytes).
// Usage: npm run outputs:encode [path]   (default: prod-outputs/amplify_outputs.json)
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const path = process.argv[2] ?? "prod-outputs/amplify_outputs.json";
const json = JSON.stringify(JSON.parse(readFileSync(path, "utf8")));
const value = gzipSync(json, { level: 9 }).toString("base64");

if (value.length > 4096) {
  console.error(`Encoded value is ${value.length} bytes, over the 4096-byte limit.`);
  process.exit(1);
}
process.stderr.write(`${path}: ${value.length} bytes encoded\n`);
process.stdout.write(value);
