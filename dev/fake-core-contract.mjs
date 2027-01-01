// Makes dev/fake-core-contract.json: what the core checks of a request before its handler runs, for the fake core
// (dev/fake-core.mjs) to check the same way (web#613).
//
//   node dev/fake-core-contract.mjs <a checkout of the core repository>
//
// The core does not write its checks operation by operation: it holds every request against a table generated from
// contract/openapi.yaml (its src/generated/contract.ts). This repository has no YAML parser, so the fake cannot read
// its copy of the contract itself; the table is taken from the core's generated one instead, and only while the
// core's contract is, byte for byte, the copy here. The file written remembers the sha256 of that copy:
// tests/fake-core-contract.test.ts is red when contract/openapi.yaml changed and this was not run again. The core's
// checkout is only read.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const core = process.argv[2];
if (!core) { console.error("usage: node dev/fake-core-contract.mjs <a checkout of the core repository>"); process.exit(2); }
const sha = (file) => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const ours = sha(path.join(here, "../contract/openapi.yaml"));
if (sha(path.join(core, "contract/openapi.yaml")) !== ours) { console.error("the core's contract/openapi.yaml is not the copy here: nothing written"); process.exit(1); }
const text = fs.readFileSync(path.join(core, "src/generated/contract.ts"), "utf8");
const start = "export const CONTRACT: Contract = ";
const contract = JSON.parse(text.slice(text.indexOf(start) + start.length, text.lastIndexOf(";")));
// What the checks read of a schema, and nothing that only describes.
const bare = (node) => (Array.isArray(node) ? node.map(bare) : node && typeof node === "object" ? Object.fromEntries(Object.entries(node).filter(([k]) => !["description", "example", "examples", "title", "default"].includes(k)).map(([k, v]) => [k, k === "properties" ? Object.fromEntries(Object.entries(v).map(([name, s]) => [name, bare(s)])) : bare(v)])) : node);
const operations = contract.operations.map((op) => ({
  operationId: op.operationId,
  method: op.method,
  path: op.path,
  params: op.params.filter((p) => p.in === "path" || p.in === "query").map((p) => ({ name: p.name, in: p.in, required: p.required, schema: bare(p.schema) })),
  bodyType: op.bodyType,
  bodyRequired: op.bodyRequired,
  body: op.body ? bare(op.body) : null,
}));
const out = { made_by: "node dev/fake-core-contract.mjs, from the core's src/generated/contract.ts", contract_sha256: ours, asset_types: contract.enums.AssetType, asset_max_bytes: contract.limits.asset_max_bytes, operations };
fs.writeFileSync(path.join(here, "fake-core-contract.json"), JSON.stringify(out) + "\n");
console.log(`${operations.length} operations written for the contract ${ours}`);
