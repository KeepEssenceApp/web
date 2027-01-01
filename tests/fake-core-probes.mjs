// web#613: the requests that tests/fake-core-contract.test.ts sends to the fake core, and what the core says to each.
//
// `check` is the core's own (its src/validate.ts, rule for rule and in its order), kept here a second time and apart
// from the copy in dev/fake-core.mjs, so that the fake is held to something that is not itself. `probes` makes, for
// every operation it is given, requests with one thing wrong each: a parameter of the wrong type, out of range or
// missing, a body that is not JSON, no object or not there, and each field of the body broken one rule at a time in
// a body the contract takes otherwise. What is expected of each is what `check` says of it, in the core's words.
const charLen = (s) => [...s].length;
const typeOf = (v) => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v === "number" ? (Number.isInteger(v) ? "integer" : "number") : typeof v);
const matchesType = (v, type) => { const t = typeOf(v); return t === type || (type === "number" && t === "integer"); };
const problem = (path, zh, en) => ({ path, zh, en });
export function check(value, schema, path = "") {
  const name = path || "body";
  if (schema.oneOf) {
    const variants = schema.oneOf, nonNull = variants.filter((v) => v.type !== "null");
    if (value === null && nonNull.length < variants.length) return null;
    const disc = schema["x-discriminator"];
    if (disc) {
      if (typeOf(value) !== "object") return problem(name, "应为对象", "must be an object");
      const tag = value[disc.property], index = typeof tag === "string" ? disc.map[tag] : undefined;
      if (index === undefined || index < 0) { const allowed = Object.keys(disc.map).join(", "); return problem(`${name}.${disc.property}`, `只能是 ${allowed} 之一`, `must be one of ${allowed}`); }
      return check(value, variants[index], path);
    }
    let first = null;
    for (const v of nonNull) { const p = check(value, v, path); if (!p) return null; first ??= p; }
    return first;
  }
  if (schema.allOf) { for (const part of schema.allOf) { const p = check(value, part, path); if (p) return p; } return null; }
  if ("const" in schema && value !== schema.const) return problem(name, `只能是 ${schema.const}`, `must be ${schema.const}`);
  if (schema.type) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((t) => matchesType(value, t))) { const want = types.join(" | "); return problem(name, `类型应为 ${want}`, `must be of type ${want}`); }
  }
  if (value === null) return null;
  if (schema.enum && !schema.enum.includes(value)) { const allowed = schema.enum.filter((v) => v !== null).join(", "); return problem(name, `只能是 ${allowed} 之一`, `must be one of ${allowed}`); }
  if (typeof value === "string") {
    const n = charLen(value);
    if (schema.maxLength !== undefined && n > schema.maxLength) return problem(name, `最多 ${schema.maxLength} 个字，现在是 ${n} 个`, `must be at most ${schema.maxLength} characters, got ${n}`);
    if (schema.minLength !== undefined && n < schema.minLength) return problem(name, `至少 ${schema.minLength} 个字`, `must be at least ${schema.minLength} characters`);
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) return problem(name, "格式不对", "has the wrong format");
    if (schema.format === "uri" && !/^[a-z][a-z0-9+.-]*:\S+$/i.test(value)) return problem(name, "应为网址", "must be a URI");
    if (schema.format === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return problem(name, "应为邮箱地址", "must be an email address");
  }
  if (typeof value === "number") {
    if (schema.maximum !== undefined && value > schema.maximum) return problem(name, `不能大于 ${schema.maximum}`, `must be at most ${schema.maximum}`);
    if (schema.minimum !== undefined && value < schema.minimum) return problem(name, `不能小于 ${schema.minimum}`, `must be at least ${schema.minimum}`);
  }
  if (Array.isArray(value)) {
    if (schema.maxItems !== undefined && value.length > schema.maxItems) return problem(name, `最多 ${schema.maxItems} 条，现在是 ${value.length} 条`, `must have at most ${schema.maxItems} entries, got ${value.length}`);
    if (schema.minItems !== undefined && value.length < schema.minItems) return problem(name, `至少 ${schema.minItems} 条`, `must have at least ${schema.minItems} entries`);
    if (schema.uniqueItems && new Set(value.map((v) => JSON.stringify(v))).size !== value.length) return problem(name, "同一项写了两遍", "holds the same entry twice");
    if (schema.items) for (let i = 0; i < value.length; i++) { const p = check(value[i], schema.items, `${path}[${i}]`); if (p) return p; }
  }
  if (typeOf(value) === "object") {
    const props = schema.properties ?? {};
    const held = Object.values(value).filter((v) => v !== undefined).length;
    if (schema.minProperties !== undefined && held < schema.minProperties) return problem(name, `至少要有 ${schema.minProperties} 个字段`, `must have at least ${schema.minProperties} ${schema.minProperties === 1 ? "field" : "fields"}`);
    if (schema.maxProperties !== undefined && held > schema.maxProperties) return problem(name, `最多只能有 ${schema.maxProperties} 个字段，现在是 ${held} 个`, `must have at most ${schema.maxProperties} ${schema.maxProperties === 1 ? "field" : "fields"}, got ${held}`);
    for (const key of schema.required ?? []) if (value[key] === undefined) return problem(path ? `${path}.${key}` : key, "必填", "is required");
    for (const [key, v] of Object.entries(value)) {
      if (v === undefined) continue;
      const sub = props[key], where = path ? `${path}.${key}` : key;
      if (!sub) { if (schema.additionalProperties === false) return problem(where, "不接受这个字段", "is not an accepted field"); continue; }
      const p = check(v, sub, where);
      if (p) return p;
    }
  }
  return null;
}
export const says = (p) => ({ zh: `字段 ${p.path}：${p.zh}。`, en: `Field ${p.path}: ${p.en}.` });
export function coerce(raw, schema) {
  const types = Array.isArray(schema.type) ? schema.type : [schema.type];
  if (types.includes("integer") || types.includes("number")) { const n = Number(raw); return raw.trim() !== "" && Number.isFinite(n) ? n : raw; }
  if (types.includes("boolean")) return raw === "true" ? true : raw === "false" ? false : raw;
  return raw;
}
/** A value the schema takes, as far as it can be made without knowing what it means. */
export function sample(schema) {
  if (schema.oneOf) { const d = schema["x-discriminator"]; if (d) { const [tag, i] = Object.entries(d.map).find(([, i]) => i >= 0); return { ...sample(schema.oneOf[i]), [d.property]: tag }; } return sample(schema.oneOf.find((v) => v.type !== "null")); }
  if (schema.allOf) return Object.assign({}, ...schema.allOf.map(sample));
  if ("const" in schema) return schema.const;
  if (schema.enum) return schema.enum.find((v) => v !== null);
  const type = Array.isArray(schema.type) ? schema.type.find((t) => t !== "null") : schema.type;
  if (type === "string") { if (schema.format === "uri") return "https://example.org/a"; if (schema.format === "email") return "reader@example.com"; if (schema.format === "date-time") return "2026-12-16T04:00:00.000Z"; if (schema.pattern) { const v = patternSample(schema.pattern); return v.padEnd(schema.minLength ?? 0, v.at(-1)); } return "a".repeat(Math.max(1, schema.minLength ?? 1)); }
  if (type === "integer" || type === "number") return schema.minimum ?? Math.min(1, schema.maximum ?? 1);
  if (type === "boolean") return true;
  if (type === "array") return Array.from({ length: schema.minItems ?? 0 }, () => sample(schema.items ?? {}));
  if (type === "object" || schema.properties) { const o = {}; for (const k of schema.required ?? []) o[k] = sample(schema.properties?.[k] ?? {}); if ((schema.minProperties ?? 0) > Object.keys(o).length) for (const k of Object.keys(schema.properties ?? {})) { if (Object.keys(o).length >= schema.minProperties) break; o[k] ??= sample(schema.properties[k]); } return o; }
  return "a";
}
function patternSample(p) { for (const s of ["2026-12-16", "2026-12", "a", "abc12345", "0".repeat(64), "21:00", "Asia/Shanghai"]) if (new RegExp(p).test(s)) return s; return "a"; }
/** Values that break one rule of `schema` each: [what, value]. */
export function breakers(schema) {
  const out = [];
  if (schema.oneOf && !schema["x-discriminator"]) { const nn = schema.oneOf.filter((v) => v.type !== "null"); if (nn.length === 1) return breakers(nn[0]); return [["type", { __nope: 1 }]].filter(() => nn.every((v) => v.type && v.type !== "object")); }
  const types = schema.type ? (Array.isArray(schema.type) ? schema.type : [schema.type]) : [];
  if (schema.enum) out.push(["enum", types.includes("integer") ? 987654 : "zzz"]);
  if (types.length) { const wrong = types.includes("string") ? (types.includes("integer") || types.includes("number") ? true : 7) : "seven"; if (!(types.includes("string") && wrong === "seven")) out.push(["type", wrong]); }
  if (!types.includes("null") && types.length) out.push(["null", null]);
  if (schema.maxLength !== undefined) out.push(["maxLength", "a".repeat(schema.maxLength + 1)]);
  if (schema.minLength) out.push(["minLength", ""]);
  if (schema.pattern) out.push(["pattern", "!!"]);
  if (schema.format === "uri") out.push(["uri", "not a uri"]);
  if (schema.format === "email") out.push(["email", "nobody"]);
  if (schema.maximum !== undefined) out.push(["maximum", schema.maximum + 1]);
  if (schema.minimum !== undefined) out.push(["minimum", schema.minimum - 1]);
  if (schema.maxItems !== undefined && schema.maxItems < 500) out.push(["maxItems", Array.from({ length: schema.maxItems + 1 }, (_, i) => (schema.items?.type === "string" ? `a${i}` : sample(schema.items ?? {})))]);
  if (schema.minItems) out.push(["minItems", []]);
  if (schema.uniqueItems) out.push(["uniqueItems", [sample(schema.items ?? {}), sample(schema.items ?? {})]]);
  return out;
}
/**
 * The requests with one thing wrong each, for the operations given (as `/__test/contract` of the fake lists them).
 * Each: the operation, the field, what is wrong, `expect` (`zh` and `en`, or `status` and `code` where the core
 * answers with a status of its own), and the request: `path`, `query`, and `body`, `raw` or `noBody`.
 */
export function probes(operations) {
  const out = [];
  for (const op of operations) {
    const add = (what, field, expect, request) => {
      const body = request.body;
      // The core's pre-check of an upload: too large, or of a type it does not take, is said before the contract is asked.
      if (op.operationId === "requestUpload" && body && typeof body === "object") {
        const max = op.body.properties.bytes.maximum;
        if (typeof body.bytes === "number" && body.bytes > max) expect = { status: 413, code: "too_large" };
        else if (typeof body.content_type === "string" && !op.body.properties.content_type.enum.includes(body.content_type)) expect = { status: 415, code: "unsupported_type" };
      }
      out.push({ op, field, what, expect, request });
    };
    const pathOf = (over = {}) => op.path.replace(/\{([^}]+)\}/g, (_, k) => encodeURIComponent(over[k] ?? String(sample(op.params.find((p) => p.name === k && p.in === "path")?.schema ?? { type: "string" }))));
    const q0 = Object.fromEntries(op.params.filter((p) => p.in === "query" && p.required).map((p) => [p.name, String(sample(p.schema))]));
    const b0 = op.bodyType === "application/json" ? sample(op.body) : undefined;
    for (const p of op.params) {
      if (p.in === "query") {
        if (p.required) { const q = { ...q0 }; delete q[p.name]; add("missing", p.name, { zh: `缺少参数 ${p.name}。`, en: `The parameter ${p.name} is missing.` }, { path: pathOf(), query: q, body: b0 }); }
        for (const [what, v] of breakers(p.schema)) {
          if (v === null || typeof v === "object") continue;
          const pr = check(coerce(String(v), p.schema), p.schema, p.name);
          if (pr) add(what, p.name, says(pr), { path: pathOf(), query: { ...q0, [p.name]: String(v) }, body: b0 });
        }
      } else if (p.in === "path") {
        for (const [what, v] of breakers(p.schema)) {
          if (v === null || typeof v !== "string" || v === "") continue;
          const pr = check(v, p.schema, p.name);
          if (pr) add(what, p.name, says(pr), { path: pathOf({ [p.name]: v }), query: q0, body: b0 });
        }
      }
    }
    if (op.bodyType !== "application/json") continue;
    add("not JSON", "body", { zh: "请求内容不是合法的 JSON。", en: "The request body is not valid JSON." }, { path: pathOf(), query: q0, raw: "{" });
    for (const [what, raw] of [["an array", "[1]"], ["a string", "\"a\""], ["a number", "7"], ["null", "null"]]) add(`not an object: ${what}`, "body", { zh: "请求内容应为 JSON 对象。", en: "The request body must be a JSON object." }, { path: pathOf(), query: q0, raw });
    if (op.bodyRequired) add("no body", "body", { zh: "缺少请求内容。", en: "The request body is missing." }, { path: pathOf(), query: q0, noBody: true });
    const by = op.body["x-discriminator"];
    const schemas = op.body.oneOf && by ? Object.entries(by.map).filter(([, i]) => i >= 0).map(([tag, i]) => [op.body.oneOf[i], { ...sample(op.body.oneOf[i]), [by.property]: tag }, `(${tag}) `]) : [[op.body, b0, ""]];
    const trial = (what, field, body) => { const pr = check(body, op.body); if (pr) add(what, field, says(pr), { path: pathOf(), query: q0, body }); };
    if (by) trial("enum", by.property, { ...b0, [by.property]: "zzz" });
    for (const [schema, base, tag] of schemas) {
      for (const k of schema.required ?? []) { const body = { ...base }; delete body[k]; trial("required", tag + k, body); }
      if (schema.additionalProperties === false) trial("unknown field", tag + "no_such_field", { ...base, no_such_field: 1 });
      if (schema.minProperties) trial("minProperties", tag + "body", {});
      for (const [k, sub] of Object.entries(schema.properties ?? {})) {
        if (k === by?.property) continue;
        for (const [what, v] of breakers(sub)) trial(what, tag + k, { ...base, [k]: v });
        const inner = sub.type === "object" || sub.properties ? sub : null;
        if (inner) {
          for (const [k2, sub2] of Object.entries(inner.properties ?? {})) for (const [what, v] of breakers(sub2)) trial(what, `${tag}${k}.${k2}`, { ...base, [k]: { ...sample(inner), [k2]: v } });
          if (inner.additionalProperties === false) trial("unknown field", `${tag}${k}.no_such_field`, { ...base, [k]: { ...sample(inner), no_such_field: 1 } });
        }
        if (sub.type === "array" && sub.items) for (const [what, v] of breakers(sub.items)) trial(what, `${tag}${k}[0]`, { ...base, [k]: [v] });
      }
    }
  }
  return out;
}
