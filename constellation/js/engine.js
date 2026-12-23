// Constellation reference engine: validation, access resolution, conditions,
// filter evaluation, scoring, pair matching, projection and search.
// Mirrors docs/schema-design.md (schemaVersion 1). Pure ES module: browser + Node.

export const DIRECTIONS = ["forward", "backward", "mutual"];
export const MODES = ["yes", "matching-filters", "match-only", "no"];
export const REVEAL_POLICIES = ["mutual-accept", "mutual-match"];
export const CORE_TYPES = ["text", "number", "boolean", "date", "datetime", "choice", "location", "url", "image", "audio", "video", "file"];
export const MEDIA_TYPES = ["image", "audio", "video", "file"];
export const FIELD_KEY_RE = /^[a-z][a-z0-9_-]*(:[a-z][a-z0-9_-]*)?$/;
export const EXT_KEY_RE = /^x-[a-z0-9]+(-[a-z0-9]+)*$/;
export const STD_ID_RE = /^[a-z][a-z0-9_-]*$/;
export const STD_REF_RE = /^[a-z][a-z0-9_-]*@[1-9]\d*$/;
export const REF_RE = /^(self|viewer|owner)\.([a-z][a-z0-9_-]*(?::[a-z][a-z0-9_-]*)?)$/;
export const MAX_COND_DEPTH = 8;
export const MAX_TREE_DEPTH = 8;

export const OPERATORS = {
  exists: { operand: "none", types: "all", quantifier: false, help: "has at least one value" },
  eq: { operand: "single value or $ref", types: "all", quantifier: true, help: "deep equality" },
  in: { operand: "array of values or $ref", types: "all", quantifier: true, help: "value is in the list" },
  gt: { operand: "value or $ref", types: ["number", "date", "datetime"], quantifier: true, help: "greater than" },
  gte: { operand: "value or $ref", types: ["number", "date", "datetime"], quantifier: true, help: "greater than or equal" },
  lt: { operand: "value or $ref", types: ["number", "date", "datetime"], quantifier: true, help: "less than" },
  lte: { operand: "value or $ref", types: ["number", "date", "datetime"], quantifier: true, help: "less than or equal" },
  between: { operand: "[min, max] inclusive", types: ["number", "date", "datetime"], quantifier: true, help: "within inclusive bounds" },
  contains: { operand: "string or $ref", types: ["text", "url"], quantifier: true, help: "case-insensitive substring" },
  "starts-with": { operand: "string or $ref", types: ["text", "url"], quantifier: true, help: "case-insensitive prefix" },
  "ends-with": { operand: "string or $ref", types: ["text", "url"], quantifier: true, help: "case-insensitive suffix" },
  matches: { operand: "regex string (RE2-style, ≤ 256 chars) or $ref", types: ["text", "url"], quantifier: true, help: "regex match" },
  "within-km": { operand: "{ near: location | $ref, km: number > 0 }", types: ["location"], quantifier: true, help: "great-circle distance ≤ km" },
  "count-gte": { operand: "integer ≥ 0", types: "all", quantifier: false, help: "at least N values" },
  "count-lte": { operand: "integer ≥ 0", types: "all", quantifier: false, help: "at most N values" },
  "count-between": { operand: "[min, max] integers", types: "all", quantifier: false, help: "value count in range" },
};

export const OPERATOR_LABELS = {
  exists: "has a value",
  eq: "equals",
  in: "is in list",
  gt: "greater than",
  gte: "greater than or equal to",
  lt: "less than",
  lte: "less than or equal to",
  between: "between (inclusive)",
  contains: "contains text",
  "starts-with": "starts with",
  "ends-with": "ends with",
  matches: "matches regular expression",
  "within-km": "within distance (km)",
  "count-gte": "count is at least",
  "count-lte": "count is at most",
  "count-between": "count is between",
};

export function operatorLabel(op) {
  return OPERATOR_LABELS[op] ?? String(op ?? "");
}

const CONSTRAINTS_BY_TYPE = {
  text: ["minLength", "maxLength", "pattern"],
  number: ["min", "max", "integer"],
  boolean: [],
  date: ["min", "max"],
  datetime: ["min", "max"],
  choice: [],
  location: [],
  url: ["maxLength"],
  image: ["allowedMime", "maxBytes"],
  audio: ["allowedMime", "maxBytes"],
  video: ["allowedMime", "maxBytes"],
  file: ["allowedMime", "maxBytes"],
};

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

export function isPlainObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

export function deepEqual(a, b) {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((v, i) => deepEqual(v, b[i]));
  }
  if (typeof a === "object") {
    const ka = Object.keys(a), kb = Object.keys(b);
    if (ka.length !== kb.length) return false;
    return ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && deepEqual(a[k], b[k]));
  }
  return false;
}

export function stableStringify(v) {
  if (Array.isArray(v)) return "[" + v.map(stableStringify).join(",") + "]";
  if (isPlainObject(v)) {
    return "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + stableStringify(v[k])).join(",") + "}";
  }
  return JSON.stringify(v);
}

export function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function formatScore(n) {
  const r = round2(n);
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

export function isValidDateStr(s) {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(0);
  dt.setUTCFullYear(y, m - 1, d);
  dt.setUTCHours(0, 0, 0, 0);
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function isValidDateTimeStr(s) {
  if (typeof s !== "string") return false;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/.test(s)) return false;
  return !Number.isNaN(Date.parse(s));
}

export function isValidUrl(s) {
  return typeof s === "string" && /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(s) && !/\s/.test(s);
}

export function isLocationShape(v) {
  return (
    isPlainObject(v) &&
    typeof v.lat === "number" && Number.isFinite(v.lat) && v.lat >= -90 && v.lat <= 90 &&
    typeof v.lng === "number" && Number.isFinite(v.lng) && v.lng >= -180 && v.lng <= 180
  );
}

export function haversineKm(a, b) {
  const R = 6371.0088;
  const toRad = (d) => (d * Math.PI) / 180;
  const lat1 = toRad(a.lat), lon1 = toRad(a.lng), lat2 = toRad(b.lat), lon2 = toRad(b.lng);
  const dLat = lat2 - lat1, dLon = lon2 - lon1;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function mimeMatches(glob, mime) {
  const escaped = glob.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*");
  try {
    return new RegExp("^" + escaped + "$").test(mime);
  } catch {
    return glob === mime;
  }
}

function standardKey(std) {
  return `${std.id}@${std.version}`;
}

// ---------------------------------------------------------------------------
// Definitions
// ---------------------------------------------------------------------------

export function buildDefs(profile, standardsMap) {
  const defs = new Map();
  const profileStandards = Array.isArray(profile?.standards) ? profile.standards : [];
  for (const ref of profileStandards) {
    const std = standardsMap.get(ref);
    if (!std?.fields || !isPlainObject(std.fields)) continue;
    for (const [key, def] of Object.entries(std.fields)) {
      if (!defs.has(key)) defs.set(key, { ...def, source: "standard", standardRef: ref });
    }
  }
  const fields = isPlainObject(profile?.fields) ? profile.fields : {};
  for (const [key, entry] of Object.entries(fields)) {
    if (!defs.has(key) && isPlainObject(entry) && typeof entry.type === "string") {
      defs.set(key, {
        type: entry.type,
        label: entry.label,
        description: entry.description,
        cardinality: entry.cardinality ?? "one",
        constraints: entry.constraints ?? {},
        options: entry.options,
        defaultAccess: undefined,
        source: "inline",
        standardRef: null,
      });
    }
  }
  return defs;
}

export function fieldDefaultAccess(def) {
  return def && def.source === "standard" ? def.defaultAccess : undefined;
}

// ---------------------------------------------------------------------------
// Validation: access descriptors, conditions, operators
// ---------------------------------------------------------------------------

export function validateAccessDescriptor(desc, path, errors, depth = 0) {
  if (typeof desc === "string") {
    if (!MODES.includes(desc)) errors.push(`${path}: unknown access shorthand "${desc}"`);
    return;
  }
  if (!isPlainObject(desc)) {
    errors.push(`${path}: access must be a string shorthand or a descriptor object`);
    return;
  }
  if ("when" in desc) {
    for (const k of Object.keys(desc)) {
      if (!["when", "then", "else"].includes(k) && !EXT_KEY_RE.test(k)) errors.push(`${path}: unexpected key "${k}"`);
    }
    if (depth > MAX_COND_DEPTH) {
      errors.push(`${path}: conditional nesting exceeds ${MAX_COND_DEPTH} levels`);
      return;
    }
    validateCondition(desc.when, `${path}.when`, errors, 0);
    if (desc.then === undefined) errors.push(`${path}: conditional requires "then"`);
    else validateAccessDescriptor(desc.then, `${path}.then`, errors, depth + 1);
    if (desc.else !== undefined) validateAccessDescriptor(desc.else, `${path}.else`, errors, depth + 1);
    return;
  }
  const mode = desc.mode;
  if (!MODES.includes(mode)) {
    errors.push(`${path}.mode: must be one of ${MODES.join(", ")}`);
    return;
  }
  for (const k of Object.keys(desc)) {
    if (["mode", "directions", "revealOn"].includes(k) || EXT_KEY_RE.test(k)) continue;
    errors.push(`${path}: unexpected key "${k}"`);
  }
  if (mode === "no") {
    if ("directions" in desc) errors.push(`${path}: "directions" is not allowed on mode "no"`);
    if ("revealOn" in desc) errors.push(`${path}: "revealOn" is only allowed on mode "match-only"`);
    return;
  }
  if ("revealOn" in desc) {
    if (mode !== "match-only") errors.push(`${path}: "revealOn" is only allowed on mode "match-only"`);
    else if (!REVEAL_POLICIES.includes(desc.revealOn)) errors.push(`${path}.revealOn: unknown unlock policy "${desc.revealOn}"`);
  }
  if ("directions" in desc) {
    if (!Array.isArray(desc.directions)) errors.push(`${path}.directions: must be an array`);
    else {
      const seen = new Set();
      for (const d of desc.directions) {
        if (!DIRECTIONS.includes(d)) errors.push(`${path}.directions: unknown direction "${d}"`);
        if (seen.has(d)) errors.push(`${path}.directions: duplicate direction "${d}"`);
        seen.add(d);
      }
    }
  }
}

export function normalizeAccessDescriptor(desc) {
  if (typeof desc === "string") desc = { mode: desc };
  if (!isPlainObject(desc) || !MODES.includes(desc.mode)) {
    return { mode: "no", directions: [], revealOn: undefined };
  }
  const mode = desc.mode;
  const dirs = Array.isArray(desc.directions) ? desc.directions.filter((d) => DIRECTIONS.includes(d)) : [...DIRECTIONS];
  const uniqueDirs = DIRECTIONS.filter((d) => dirs.includes(d));
  return {
    mode,
    revealOn: mode === "match-only" ? (desc.revealOn ?? "mutual-accept") : undefined,
    directions: mode === "no" ? [] : (desc.directions === undefined ? [...DIRECTIONS] : uniqueDirs),
  };
}

function isRefObject(v) {
  return isPlainObject(v) && "$ref" in v;
}

export function validateValueExpr(v, allowedSubjects, path, errors) {
  if (!isRefObject(v)) return false;
  const keys = Object.keys(v);
  if (keys.length !== 1) errors.push(`${path}: a $ref object must contain only "$ref"`);
  const s = v.$ref;
  const m = typeof s === "string" ? REF_RE.exec(s) : null;
  if (!m) errors.push(`${path}.$ref: invalid reference ${JSON.stringify(s)} (expected <subject>.<field>)`);
  else if (!allowedSubjects.includes(m[1])) errors.push(`${path}.$ref: subject "${m[1]}" is not allowed here (allowed: ${allowedSubjects.join(", ")})`);
  return true;
}

export function validateLeafOperand(node, path, errors, allowedRefSubjects) {
  const op = node.op;
  const meta = OPERATORS[op];
  if (!meta) {
    errors.push(`${path}.op: unknown operator ${JSON.stringify(op)}`);
    return;
  }
  const has = node.value !== undefined;
  const value = node.value;
  if (node.quantifier !== undefined) {
    if (!["any", "all", "none"].includes(node.quantifier)) errors.push(`${path}.quantifier: must be any, all or none`);
    else if (!meta.quantifier) errors.push(`${path}.quantifier: not allowed for operator "${op}"`);
  }
  if (node.onMissing !== undefined && !["fail", "pass", "ignore"].includes(node.onMissing)) {
    errors.push(`${path}.onMissing: must be fail, pass or ignore`);
  }
  const vpath = `${path}.value`;
  const isInt = (n) => Number.isInteger(n);
  switch (op) {
    case "exists":
      if (has) errors.push(`${path}: "exists" takes no value`);
      break;
    case "count-gte":
    case "count-lte":
      if (!has || !isInt(value) || value < 0) errors.push(`${vpath}: expected an integer ≥ 0`);
      break;
    case "count-between":
      if (!has || !Array.isArray(value) || value.length !== 2 || !isInt(value[0]) || !isInt(value[1]) || value[0] < 0 || value[0] > value[1]) {
        errors.push(`${vpath}: expected [min, max] integers with 0 ≤ min ≤ max`);
      }
      break;
    case "in":
      if (!has) errors.push(`${path}: "in" requires a value`);
      else if (isRefObject(value)) validateValueExpr(value, allowedRefSubjects, vpath, errors);
      else if (!Array.isArray(value) || value.length === 0) errors.push(`${vpath}: expected a non-empty array or a $ref`);
      break;
    case "between":
      if (!has || !Array.isArray(value) || value.length !== 2) {
        errors.push(`${vpath}: expected [min, max]`);
      } else if (isRefObject(value[0]) || isRefObject(value[1])) {
        errors.push(`${vpath}: $ref is not allowed inside between bounds`);
      } else if (typeof value[0] === "number" && typeof value[1] === "number") {
        if (value[0] > value[1]) errors.push(`${vpath}: min must be ≤ max`);
      } else if (isValidDateStr(value[0]) && isValidDateStr(value[1])) {
        if (value[0] > value[1]) errors.push(`${vpath}: min must be ≤ max`);
      } else if (isValidDateTimeStr(value[0]) && isValidDateTimeStr(value[1])) {
        if (Date.parse(value[0]) > Date.parse(value[1])) errors.push(`${vpath}: min must be ≤ max`);
      } else {
        errors.push(`${vpath}: expected two numbers, two dates or two datetimes`);
      }
      break;
    case "gt":
    case "gte":
    case "lt":
    case "lte":
      if (!has) errors.push(`${path}: "${op}" requires a value`);
      else if (!isRefObject(value) && !(typeof value === "number" && Number.isFinite(value)) && !isValidDateStr(value) && !isValidDateTimeStr(value)) {
        errors.push(`${vpath}: expected a number, date, datetime or $ref`);
      } else if (isRefObject(value)) validateValueExpr(value, allowedRefSubjects, vpath, errors);
      break;
    case "eq":
      if (!has) errors.push(`${path}: "eq" requires a value`);
      else if (Array.isArray(value)) errors.push(`${vpath}: "eq" takes a single value (use "in" for lists)`);
      else if (isRefObject(value)) validateValueExpr(value, allowedRefSubjects, vpath, errors);
      break;
    case "contains":
    case "starts-with":
    case "ends-with":
      if (!has) errors.push(`${path}: "${op}" requires a value`);
      else if (isRefObject(value)) validateValueExpr(value, allowedRefSubjects, vpath, errors);
      else if (typeof value !== "string") errors.push(`${vpath}: expected a string or $ref`);
      break;
    case "matches":
      if (!has) errors.push(`${path}: "matches" requires a value`);
      else if (isRefObject(value)) validateValueExpr(value, allowedRefSubjects, vpath, errors);
      else if (typeof value !== "string") errors.push(`${vpath}: expected a regex string or $ref`);
      else {
        if (value.length > 256) errors.push(`${vpath}: regex is longer than 256 characters`);
        try { new RegExp(value); } catch (e) { errors.push(`${vpath}: invalid regex (${e.message})`); }
      }
      break;
    case "within-km": {
      if (!has || !isPlainObject(value)) {
        errors.push(`${vpath}: expected { "near": location | $ref, "km": number > 0 }`);
        break;
      }
      for (const k of Object.keys(value)) if (!["near", "km"].includes(k)) errors.push(`${vpath}: unexpected key "${k}"`);
      if (typeof value.km !== "number" || !(value.km > 0)) errors.push(`${vpath}.km: expected a number > 0`);
      if (value.near === undefined) errors.push(`${vpath}.near: required`);
      else if (isRefObject(value.near)) validateValueExpr(value.near, allowedRefSubjects, `${vpath}.near`, errors);
      else if (!isLocationShape(value.near)) errors.push(`${vpath}.near: expected a location object or $ref`);
      break;
    }
    default:
      break;
  }
}

export function validateCondition(cond, path, errors, depth = 0) {
  if (!isPlainObject(cond)) {
    errors.push(`${path}: condition must be an object`);
    return;
  }
  if (depth > MAX_COND_DEPTH) {
    errors.push(`${path}: condition nesting exceeds ${MAX_COND_DEPTH} levels`);
    return;
  }
  const combKeys = ["all", "any", "not"].filter((k) => k in cond);
  const leafKeys = ["subject", "target", "op", "value", "quantifier"].filter((k) => k in cond);
  if (combKeys.length > 0) {
    if (combKeys.length > 1) errors.push(`${path}: a condition node takes only one of all/any/not`);
    if (leafKeys.length > 0) errors.push(`${path}: a condition node cannot mix all/any/not with leaf keys`);
    for (const k of Object.keys(cond)) {
      if (!["all", "any", "not"].includes(k) && !EXT_KEY_RE.test(k)) errors.push(`${path}: unexpected key "${k}"`);
    }
    const key = combKeys[0];
    if (key === "not") validateCondition(cond.not, `${path}.not`, errors, depth + 1);
    else {
      if (!Array.isArray(cond[key]) || cond[key].length === 0) errors.push(`${path}.${key}: expected a non-empty array`);
      else cond[key].forEach((c, i) => validateCondition(c, `${path}.${key}[${i}]`, errors, depth + 1));
    }
    return;
  }
  for (const k of Object.keys(cond)) {
    if (!["subject", "target", "op", "value", "quantifier"].includes(k) && !EXT_KEY_RE.test(k)) errors.push(`${path}: unexpected key "${k}"`);
  }
  if (cond.subject !== undefined && !["viewer", "owner"].includes(cond.subject)) errors.push(`${path}.subject: must be "viewer" or "owner"`);
  if (typeof cond.target !== "string" || !FIELD_KEY_RE.test(cond.target)) errors.push(`${path}.target: expected a valid field key`);
  if (typeof cond.op !== "string") errors.push(`${path}.op: required`);
  else validateLeafOperand(cond, path, errors, ["viewer", "owner"]);
}

export function validateCriterionNode(node, path, errors, depth, topLevel, seenIds) {
  if (!isPlainObject(node)) {
    errors.push(`${path}: criterion must be an object`);
    return;
  }
  if (depth > MAX_TREE_DEPTH) {
    errors.push(`${path}: criterion nesting exceeds ${MAX_TREE_DEPTH} levels`);
    return;
  }
  const combKeys = ["all", "any", "not"].filter((k) => k in node);
  const leafKeys = ["target", "op", "value", "quantifier", "onMissing"].filter((k) => k in node);
  const allowedMeta = topLevel ? ["id", "level", "weight", "group"] : [];
  if (topLevel) {
    if (node.id !== undefined) {
      if (typeof node.id !== "string" || node.id.length === 0) errors.push(`${path}.id: must be a non-empty string`);
      else if (seenIds.has(node.id)) errors.push(`${path}.id: duplicate criterion id "${node.id}"`);
      else seenIds.add(node.id);
    }
    const level = node.level ?? "required";
    if (!["required", "preferred"].includes(level)) errors.push(`${path}.level: must be "required" or "preferred"`);
    if (level === "required") {
      if ("weight" in node) errors.push(`${path}.weight: not allowed on required criteria`);
      if ("group" in node) errors.push(`${path}.group: not allowed on required criteria`);
    } else {
      if ("weight" in node && (typeof node.weight !== "number" || !Number.isFinite(node.weight) || !(node.weight > 0))) errors.push(`${path}.weight: expected a number > 0`);
      if ("group" in node && (typeof node.group !== "string" || node.group.length === 0)) errors.push(`${path}.group: expected a non-empty string`);
    }
  }
  for (const k of Object.keys(node)) {
    if ([...allowedMeta, ...combKeys, ...leafKeys].includes(k) || EXT_KEY_RE.test(k)) continue;
    errors.push(`${path}: unexpected key "${k}"`);
  }
  if (combKeys.length > 1) {
    errors.push(`${path}: a criterion takes only one of all/any/not`);
    return;
  }
  if (combKeys.length === 1) {
    if (leafKeys.some((k) => k in node)) errors.push(`${path}: cannot mix a combinator with leaf keys`);
    const key = combKeys[0];
    if (key === "not") validateCriterionNode(node.not, `${path}.not`, errors, depth + 1, false, seenIds);
    else {
      if (!Array.isArray(node[key]) || node[key].length === 0) errors.push(`${path}.${key}: expected a non-empty array`);
      else node[key].forEach((c, i) => validateCriterionNode(c, `${path}.${key}[${i}]`, errors, depth + 1, false, seenIds));
    }
    return;
  }
  if (!("target" in node) || typeof node.target !== "string" || !FIELD_KEY_RE.test(node.target)) {
    errors.push(`${path}.target: expected a valid field key`);
  }
  if (typeof node.op !== "string") errors.push(`${path}.op: required`);
  else validateLeafOperand(node, path, errors, ["self"]);
}

export function validateFilters(f, path, errors) {
  if (!isPlainObject(f)) {
    errors.push(`${path}: filters must be an object`);
    return;
  }
  for (const k of Object.keys(f)) {
    if (!["thresholds", "groups", "criteria"].includes(k) && !EXT_KEY_RE.test(k)) errors.push(`${path}: unexpected key "${k}"`);
  }
  if (f.thresholds !== undefined) {
    if (!isPlainObject(f.thresholds)) errors.push(`${path}.thresholds: must be an object`);
    else {
      for (const k of Object.keys(f.thresholds)) {
        if (!["forward", "backward", "mutual"].includes(k) && !EXT_KEY_RE.test(k)) errors.push(`${path}.thresholds: unexpected key "${k}"`);
      }
      for (const k of ["forward", "backward", "mutual"]) {
        if (k in f.thresholds) {
          const v = f.thresholds[k];
          if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 100) errors.push(`${path}.thresholds.${k}: expected a number in [0, 100]`);
        }
      }
    }
  }
  if (f.groups !== undefined) {
    if (!isPlainObject(f.groups)) errors.push(`${path}.groups: must be an object`);
    else {
      for (const [g, cfg] of Object.entries(f.groups)) {
        if (g.length === 0) errors.push(`${path}.groups: group names must be non-empty`);
        if (!isPlainObject(cfg)) { errors.push(`${path}.groups.${g}: must be an object`); continue; }
        for (const k of Object.keys(cfg)) {
          if (!["weight", "threshold"].includes(k) && !EXT_KEY_RE.test(k)) errors.push(`${path}.groups.${g}: unexpected key "${k}"`);
        }
        if ("weight" in cfg && (typeof cfg.weight !== "number" || !Number.isFinite(cfg.weight) || !(cfg.weight > 0))) errors.push(`${path}.groups.${g}.weight: expected a number > 0`);
        if ("threshold" in cfg && (typeof cfg.threshold !== "number" || !Number.isFinite(cfg.threshold) || cfg.threshold < 0 || cfg.threshold > 100)) errors.push(`${path}.groups.${g}.threshold: expected a number in [0, 100]`);
      }
    }
  }
  if (f.criteria !== undefined) {
    if (!Array.isArray(f.criteria)) errors.push(`${path}.criteria: must be an array`);
    else {
      const seen = new Set();
      f.criteria.forEach((node, i) => validateCriterionNode(node, `${path}.criteria[${i}]`, errors, 0, true, seen));
    }
  }
}

// ---------------------------------------------------------------------------
// Validation: standards & profiles
// ---------------------------------------------------------------------------

const STD_FIELD_KEYS = ["type", "label", "description", "required", "cardinality", "constraints", "options", "defaultAccess"];
const INLINE_FIELD_KEYS = ["type", "label", "description", "cardinality", "constraints", "options"];

export function validateFieldDefinition(key, def, path, errors, inline = false) {
  if (!FIELD_KEY_RE.test(key)) errors.push(`${path}: invalid field key "${key}"`);
  if (!isPlainObject(def)) {
    errors.push(`${path}: field definition must be an object`);
    return;
  }
  const allowed = inline ? [...INLINE_FIELD_KEYS, "values", "access"] : STD_FIELD_KEYS;
  for (const k of Object.keys(def)) {
    if (allowed.includes(k) || EXT_KEY_RE.test(k)) continue;
    if (inline && k === "required") errors.push(`${path}: inline fields cannot be required`);
    else errors.push(`${path}: unexpected key "${k}"`);
  }
  if (typeof def.type !== "string" || !CORE_TYPES.includes(def.type)) {
    errors.push(`${path}.type: ${inline ? "required, " : ""}must be one of ${CORE_TYPES.join(", ")}`);
  }
  if (def.label !== undefined && typeof def.label !== "string") errors.push(`${path}.label: must be a string`);
  if (def.description !== undefined && typeof def.description !== "string") errors.push(`${path}.description: must be a string`);
  if (!inline && def.required !== undefined && typeof def.required !== "boolean") errors.push(`${path}.required: must be a boolean`);
  const card = def.cardinality ?? "one";
  if (!["one", "many"].includes(card)) errors.push(`${path}.cardinality: must be "one" or "many"`);
  if (def.type === "choice") {
    if (!Array.isArray(def.options) || def.options.length === 0) errors.push(`${path}.options: required non-empty array for choice fields`);
    else {
      const seen = new Set();
      for (const o of def.options) {
        if (typeof o !== "string" || o.length === 0) errors.push(`${path}.options: options must be non-empty strings`);
        else if (seen.has(o)) errors.push(`${path}.options: duplicate option "${o}"`);
        seen.add(o);
      }
    }
  } else if (def.options !== undefined) {
    errors.push(`${path}.options: only allowed for choice fields`);
  }
  if (def.constraints !== undefined) {
    if (!isPlainObject(def.constraints)) errors.push(`${path}.constraints: must be an object`);
    else {
      const allowedC = [...(CONSTRAINTS_BY_TYPE[def.type] ?? []), ...(card === "many" ? ["minItems", "maxItems"] : [])];
      const c = def.constraints;
      for (const k of Object.keys(c)) {
        if (!allowedC.includes(k)) errors.push(`${path}.constraints: "${k}" is not a valid constraint for type ${def.type}${card === "many" ? " []" : ""}`);
      }
      const isInt = (n) => Number.isInteger(n);
      if ("minLength" in c && (!isInt(c.minLength) || c.minLength < 0)) errors.push(`${path}.constraints.minLength: expected an integer ≥ 0`);
      if ("maxLength" in c && (!isInt(c.maxLength) || c.maxLength < 0)) errors.push(`${path}.constraints.maxLength: expected an integer ≥ 0`);
      if (isInt(c.minLength) && isInt(c.maxLength) && c.minLength > c.maxLength) errors.push(`${path}.constraints: minLength > maxLength`);
      if ("pattern" in c) {
        if (typeof c.pattern !== "string") errors.push(`${path}.constraints.pattern: expected a string`);
        else { try { new RegExp(c.pattern); } catch (e) { errors.push(`${path}.constraints.pattern: invalid regex (${e.message})`); } }
      }
      if ("min" in c || "max" in c) {
        if (def.type === "number") {
          if ("min" in c && (typeof c.min !== "number" || !Number.isFinite(c.min))) errors.push(`${path}.constraints.min: expected a number`);
          if ("max" in c && (typeof c.max !== "number" || !Number.isFinite(c.max))) errors.push(`${path}.constraints.max: expected a number`);
          if (typeof c.min === "number" && typeof c.max === "number" && c.min > c.max) errors.push(`${path}.constraints: min > max`);
        } else if (def.type === "date") {
          if ("min" in c && !isValidDateStr(c.min)) errors.push(`${path}.constraints.min: expected a date YYYY-MM-DD`);
          if ("max" in c && !isValidDateStr(c.max)) errors.push(`${path}.constraints.max: expected a date YYYY-MM-DD`);
          if (isValidDateStr(c.min) && isValidDateStr(c.max) && c.min > c.max) errors.push(`${path}.constraints: min > max`);
        } else if (def.type === "datetime") {
          if ("min" in c && !isValidDateTimeStr(c.min)) errors.push(`${path}.constraints.min: expected an RFC 3339 datetime`);
          if ("max" in c && !isValidDateTimeStr(c.max)) errors.push(`${path}.constraints.max: expected an RFC 3339 datetime`);
          if (isValidDateTimeStr(c.min) && isValidDateTimeStr(c.max) && Date.parse(c.min) > Date.parse(c.max)) errors.push(`${path}.constraints: min > max`);
        }
      }
      if ("integer" in c && typeof c.integer !== "boolean") errors.push(`${path}.constraints.integer: expected a boolean`);
      if ("allowedMime" in c) {
        if (!Array.isArray(c.allowedMime) || c.allowedMime.length === 0 || !c.allowedMime.every((m) => typeof m === "string" && m.length > 0)) {
          errors.push(`${path}.constraints.allowedMime: expected a non-empty array of MIME glob strings`);
        }
      }
      if ("maxBytes" in c && (!isInt(c.maxBytes) || c.maxBytes < 0)) errors.push(`${path}.constraints.maxBytes: expected an integer ≥ 0`);
      for (const k of ["minItems", "maxItems"]) {
        if (k in c && (!isInt(c[k]) || c[k] < 0)) errors.push(`${path}.constraints.${k}: expected an integer ≥ 0`);
      }
      if (isInt(c.minItems) && isInt(c.maxItems) && c.minItems > c.maxItems) errors.push(`${path}.constraints: minItems > maxItems`);
    }
  }
  if (!inline && def.defaultAccess !== undefined) validateAccessDescriptor(def.defaultAccess, `${path}.defaultAccess`, errors);
}

export function validateStandard(std) {
  const errors = [];
  if (!isPlainObject(std)) return ["standard: must be an object"];
  if (std.schemaVersion !== 1) errors.push("schemaVersion: must be 1");
  if (typeof std.id !== "string" || !STD_ID_RE.test(std.id)) errors.push("id: must match ^[a-z][a-z0-9_-]*$");
  if (!Number.isInteger(std.version) || std.version < 1) errors.push("version: must be a positive integer");
  if (std.title !== undefined && typeof std.title !== "string") errors.push("title: must be a string");
  if (std.description !== undefined && typeof std.description !== "string") errors.push("description: must be a string");
  for (const k of Object.keys(std)) {
    if (!["schemaVersion", "id", "version", "title", "description", "fields"].includes(k) && !EXT_KEY_RE.test(k)) errors.push(`unexpected key "${k}"`);
  }
  if (!isPlainObject(std.fields)) {
    errors.push("fields: must be an object");
    return errors;
  }
  const seen = new Set();
  for (const [key, def] of Object.entries(std.fields)) {
    if (seen.has(key)) errors.push(`fields.${key}: duplicate key`);
    seen.add(key);
    validateFieldDefinition(key, def, `fields.${key}`, errors, false);
  }
  return errors;
}

export function checkValue(def, v, path, errors) {
  const t = def.type;
  const c = isPlainObject(def.constraints) ? def.constraints : {};
  let ok = true;
  const fail = (msg) => { ok = false; errors.push(`${path}: ${msg}`); };
  switch (t) {
    case "text":
      if (typeof v !== "string") { fail("expected string"); break; }
      if (c.minLength !== undefined && v.length < c.minLength) fail(`shorter than minLength ${c.minLength}`);
      if (c.maxLength !== undefined && v.length > c.maxLength) fail(`longer than maxLength ${c.maxLength}`);
      if (c.pattern !== undefined) {
        try { if (!new RegExp(c.pattern).test(v)) fail(`does not match pattern ${c.pattern}`); } catch { /* invalid pattern reported on definition */ }
      }
      break;
    case "number":
      if (typeof v !== "number" || !Number.isFinite(v)) { fail("expected finite number"); break; }
      if (c.integer === true && !Number.isInteger(v)) fail("expected integer");
      if (c.min !== undefined && v < c.min) fail(`below min ${c.min}`);
      if (c.max !== undefined && v > c.max) fail(`above max ${c.max}`);
      break;
    case "boolean":
      if (typeof v !== "boolean") fail("expected boolean");
      break;
    case "date":
      if (!isValidDateStr(v)) { fail("expected date YYYY-MM-DD"); break; }
      if (c.min !== undefined && v < c.min) fail(`before min ${c.min}`);
      if (c.max !== undefined && v > c.max) fail(`after max ${c.max}`);
      break;
    case "datetime":
      if (!isValidDateTimeStr(v)) { fail("expected RFC 3339 datetime"); break; }
      if (c.min !== undefined && Date.parse(v) < Date.parse(c.min)) fail(`before min ${c.min}`);
      if (c.max !== undefined && Date.parse(v) > Date.parse(c.max)) fail(`after max ${c.max}`);
      break;
    case "choice":
      if (typeof v !== "string") { fail("expected string"); break; }
      if (!Array.isArray(def.options) || !def.options.includes(v)) fail(`value ${JSON.stringify(v)} is not one of the options`);
      break;
    case "location": {
      if (!isPlainObject(v)) { fail("expected location object"); break; }
      for (const k of Object.keys(v)) {
        if (!["lat", "lng", "label", "precisionKm"].includes(k)) fail(`unexpected key "${k}"`);
      }
      if (typeof v.lat !== "number" || !Number.isFinite(v.lat) || v.lat < -90 || v.lat > 90) fail("lat must be a number in [-90, 90]");
      if (typeof v.lng !== "number" || !Number.isFinite(v.lng) || v.lng < -180 || v.lng > 180) fail("lng must be a number in [-180, 180]");
      if (v.label !== undefined && typeof v.label !== "string") fail("label must be a string");
      if (v.precisionKm !== undefined && (typeof v.precisionKm !== "number" || !Number.isFinite(v.precisionKm) || !(v.precisionKm > 0))) fail("precisionKm must be a number > 0");
      break;
    }
    case "url":
      if (!isValidUrl(v)) { fail("expected absolute URL string"); break; }
      if (c.maxLength !== undefined && v.length > c.maxLength) fail(`longer than maxLength ${c.maxLength}`);
      break;
    case "image":
    case "audio":
    case "video":
    case "file": {
      if (!isPlainObject(v)) { fail("expected media object"); break; }
      const allowed = ["src", "mime", "alt", "title", "caption", "sha256", "bytes", "width", "height", "durationMs"];
      for (const k of Object.keys(v)) {
        if (!allowed.includes(k) && !EXT_KEY_RE.test(k)) fail(`unexpected key "${k}"`);
      }
      if (typeof v.src !== "string" || v.src.length === 0) fail("src must be a non-empty string");
      for (const k of ["mime", "alt", "title", "caption", "sha256"]) {
        if (v[k] !== undefined && typeof v[k] !== "string") fail(`${k} must be a string`);
      }
      for (const k of ["bytes", "width", "height", "durationMs"]) {
        if (v[k] !== undefined && (typeof v[k] !== "number" || !Number.isFinite(v[k]) || v[k] < 0)) fail(`${k} must be a number ≥ 0`);
      }
      if (typeof v.mime === "string" && Array.isArray(c.allowedMime) && c.allowedMime.length > 0 && !c.allowedMime.some((g) => mimeMatches(g, v.mime))) {
        fail(`mime "${v.mime}" is not allowed`);
      }
      if (c.maxBytes !== undefined && typeof v.bytes === "number" && v.bytes > c.maxBytes) fail(`bytes exceeds maxBytes ${c.maxBytes}`);
      break;
    }
    default:
      fail(`unknown type "${t}"`);
  }
  return ok;
}

export function validateProfile(profile, standardsMap) {
  const errors = [];
  if (!isPlainObject(profile)) return ["profile: must be an object"];
  if (profile.schemaVersion !== 1) errors.push("schemaVersion: must be 1");
  if (typeof profile.id !== "string" || profile.id.length === 0) errors.push("id: must be a non-empty string");
  for (const k of Object.keys(profile)) {
    if (!["schemaVersion", "id", "standards", "fields", "filters"].includes(k) && !EXT_KEY_RE.test(k)) errors.push(`unexpected key "${k}"`);
  }
  const stdDefs = new Map();
  const seenStdIds = new Set();
  if (profile.standards !== undefined) {
    if (!Array.isArray(profile.standards)) errors.push("standards: must be an array");
    else {
      profile.standards.forEach((ref, i) => {
        if (typeof ref !== "string" || !STD_REF_RE.test(ref)) {
          errors.push(`standards[${i}]: invalid reference ${JSON.stringify(ref)} (expected id@version)`);
          return;
        }
        const std = standardsMap.get(ref);
        if (!std) {
          errors.push(`standards[${i}]: unknown standard "${ref}"`);
          return;
        }
        if (seenStdIds.has(std.id)) errors.push(`standards[${i}]: duplicate standard id "${std.id}"`);
        seenStdIds.add(std.id);
        for (const [key, def] of Object.entries(std.fields ?? {})) {
          if (stdDefs.has(key)) errors.push(`standards[${i}]: field key collision "${key}" between standards`);
          else stdDefs.set(key, { def, ref });
        }
      });
    }
  }
  if (!isPlainObject(profile.fields)) {
    errors.push("fields: must be an object");
  } else {
    for (const [key, entry] of Object.entries(profile.fields)) {
      const path = `fields.${key}`;
      if (!FIELD_KEY_RE.test(key)) errors.push(`${path}: invalid field key`);
      if (!isPlainObject(entry)) {
        errors.push(`${path}: field entry must be an object`);
        continue;
      }
      const stdInfo = stdDefs.get(key);
      let def;
      if (stdInfo) {
        def = stdInfo.def;
        for (const k of Object.keys(entry)) {
          if (!["values", "access"].includes(k) && !EXT_KEY_RE.test(k)) {
            errors.push(`${path}: standard-defined field cannot declare "${k}"`);
          }
        }
      } else {
        validateFieldDefinition(key, entry, path, errors, true);
        def = { type: entry.type, cardinality: entry.cardinality ?? "one", constraints: entry.constraints ?? {}, options: entry.options };
      }
      const cardinality = def.cardinality ?? "one";
      if (!("values" in entry)) errors.push(`${path}.values: required array`);
      else if (!Array.isArray(entry.values)) errors.push(`${path}.values: must be an array`);
      else {
        const vals = entry.values;
        if (cardinality !== "many" && vals.length > 1) errors.push(`${path}.values: cardinality "one" allows at most 1 value`);
        const c = isPlainObject(def.constraints) ? def.constraints : {};
        if (cardinality === "many") {
          if (c.minItems !== undefined && vals.length < c.minItems) errors.push(`${path}.values: needs at least ${c.minItems} value(s)`);
          if (c.maxItems !== undefined && vals.length > c.maxItems) errors.push(`${path}.values: allows at most ${c.maxItems} value(s)`);
        }
        const seenVals = new Set();
        vals.forEach((v, i) => {
          checkValue(def, v, `${path}.values[${i}]`, errors);
          const s = stableStringify(v);
          if (seenVals.has(s)) errors.push(`${path}.values[${i}]: duplicate value`);
          seenVals.add(s);
        });
      }
      if ("access" in entry) validateAccessDescriptor(entry.access, `${path}.access`, errors);
    }
    for (const [key, { def, ref }] of stdDefs.entries()) {
      if (def.required === true) {
        const entry = profile.fields[key];
        if (!entry || !Array.isArray(entry.values) || entry.values.length === 0) {
          errors.push(`fields.${key}: required by ${ref} but has no value`);
        }
      }
    }
  }
  if ("filters" in profile && profile.filters !== undefined) validateFilters(profile.filters, "filters", errors);
  return errors;
}

// ---------------------------------------------------------------------------
// Conditions & access resolution
// ---------------------------------------------------------------------------

function compareTyped(ttype, a, b) {
  if (ttype === "number") {
    if (typeof a !== "number" || typeof b !== "number" || !Number.isFinite(a) || !Number.isFinite(b)) return null;
    return a < b ? -1 : a > b ? 1 : 0;
  }
  if (ttype === "date") {
    if (!isValidDateStr(a) || !isValidDateStr(b)) return null;
    return a < b ? -1 : a > b ? 1 : 0;
  }
  if (ttype === "datetime") {
    if (!isValidDateTimeStr(a) || !isValidDateTimeStr(b)) return null;
    const ta = Date.parse(a), tb = Date.parse(b);
    return ta < tb ? -1 : ta > tb ? 1 : 0;
  }
  return null;
}

function resolveOperand(raw, ctx) {
  if (isPlainObject(raw)) {
    const keys = Object.keys(raw);
    if (keys.length === 1 && keys[0] === "$ref") {
      if (typeof raw.$ref !== "string") return { ok: false, reason: "operand-missing" };
      const m = REF_RE.exec(raw.$ref);
      if (!m) return { ok: false, reason: "incompatible" };
      const prof = ctx[m[1]];
      if (!prof) return { ok: false, reason: "operand-missing" };
      const vals = prof.fields?.[m[2]]?.values;
      if (!Array.isArray(vals) || vals.length === 0) return { ok: false, reason: "operand-missing" };
      return { ok: true, value: vals };
    }
    const out = {};
    for (const [k, v] of Object.entries(raw)) {
      if (EXT_KEY_RE.test(k)) { out[k] = v; continue; }
      const r = resolveOperand(v, ctx);
      if (!r.ok) return r;
      out[k] = r.value;
    }
    return { ok: true, value: out };
  }
  return { ok: true, value: raw };
}

function combineQuantifier(results, q) {
  if (q === "all") return results.every(Boolean);
  if (q === "none") return !results.some(Boolean);
  return results.some(Boolean);
}

export function evaluatePredicate(op, tv, ttype, rawValue, quantifier, ctx) {
  const q = quantifier ?? "any";
  if (op === "exists") return { ok: true, pass: tv.length > 0 };
  if (op === "count-gte" || op === "count-lte" || op === "count-between") {
    const v = rawValue;
    if (op === "count-gte") {
      if (!Number.isInteger(v) || v < 0) return { ok: false, reason: "incompatible" };
      return { ok: true, pass: tv.length >= v };
    }
    if (op === "count-lte") {
      if (!Number.isInteger(v) || v < 0) return { ok: false, reason: "incompatible" };
      return { ok: true, pass: tv.length <= v };
    }
    if (!Array.isArray(v) || v.length !== 2 || !Number.isInteger(v[0]) || !Number.isInteger(v[1]) || v[0] < 0 || v[0] > v[1]) {
      return { ok: false, reason: "incompatible" };
    }
    return { ok: true, pass: tv.length >= v[0] && tv.length <= v[1] };
  }
  const res = resolveOperand(rawValue, ctx);
  if (!res.ok) return res;
  const val = res.value;
  if (op === "eq" || op === "in") {
    const O = Array.isArray(val) ? val : [val];
    const results = tv.map((t) => O.some((o) => deepEqual(t, o)));
    return { ok: true, pass: combineQuantifier(results, q) };
  }
  if (op === "gt" || op === "gte" || op === "lt" || op === "lte") {
    if (!["number", "date", "datetime"].includes(ttype)) return { ok: false, reason: "incompatible" };
    const O = Array.isArray(val) ? val : [val];
    if (O.length === 0 || !O.every((o) => compareTyped(ttype, o, o) === 0)) return { ok: false, reason: "incompatible" };
    const test = (t) => O.some((o) => {
      const c = compareTyped(ttype, t, o);
      if (c === null) return false;
      return op === "gt" ? c > 0 : op === "gte" ? c >= 0 : op === "lt" ? c < 0 : c <= 0;
    });
    return { ok: true, pass: combineQuantifier(tv.map(test), q) };
  }
  if (op === "between") {
    if (!["number", "date", "datetime"].includes(ttype)) return { ok: false, reason: "incompatible" };
    if (!Array.isArray(rawValue) || rawValue.length !== 2) return { ok: false, reason: "incompatible" };
    const [lo, hi] = rawValue;
    if (compareTyped(ttype, lo, hi) === null || compareTyped(ttype, lo, hi) > 0) return { ok: false, reason: "incompatible" };
    const results = tv.map((t) => {
      const a = compareTyped(ttype, t, lo), b = compareTyped(ttype, t, hi);
      return a !== null && b !== null && a >= 0 && b <= 0;
    });
    return { ok: true, pass: combineQuantifier(results, q) };
  }
  if (op === "contains" || op === "starts-with" || op === "ends-with" || op === "matches") {
    if (!["text", "url"].includes(ttype)) return { ok: false, reason: "incompatible" };
    const O = Array.isArray(val) ? val : [val];
    if (O.length === 0 || !O.every((o) => typeof o === "string")) return { ok: false, reason: "incompatible" };
    let regexes = null;
    if (op === "matches") {
      try {
        regexes = O.map((o) => {
          if (o.length > 256) throw new Error("regex too long");
          if (o.startsWith("(?i)")) return new RegExp(o.slice(4), "i");
          return new RegExp(o);
        });
      } catch {
        return { ok: false, reason: "incompatible" };
      }
    }
    const test = (t) => {
      if (typeof t !== "string") return false;
      if (op === "contains") { const tl = t.toLowerCase(); return O.some((o) => tl.includes(o.toLowerCase())); }
      if (op === "starts-with") { const tl = t.toLowerCase(); return O.some((o) => tl.startsWith(o.toLowerCase())); }
      if (op === "ends-with") { const tl = t.toLowerCase(); return O.some((o) => tl.endsWith(o.toLowerCase())); }
      return regexes.some((re) => re.test(t));
    };
    return { ok: true, pass: combineQuantifier(tv.map(test), q) };
  }
  if (op === "within-km") {
    if (ttype !== "location") return { ok: false, reason: "incompatible" };
    if (!isPlainObject(val) || typeof val.km !== "number" || !(val.km > 0) || val.near === undefined) return { ok: false, reason: "incompatible" };
    let near = Array.isArray(val.near) ? val.near[0] : val.near;
    if (near === undefined || near === null) return { ok: false, reason: "operand-missing" };
    if (!isLocationShape(near)) return { ok: false, reason: "incompatible" };
    const results = tv.map((t) => isLocationShape(t) && haversineKm(t, near) <= val.km);
    return { ok: true, pass: combineQuantifier(results, q) };
  }
  return { ok: false, reason: "incompatible" };
}

export function evalCondition(cond, viewer, owner, standardsMap) {
  if (!isPlainObject(cond)) return false;
  if (Array.isArray(cond.all)) return cond.all.every((c) => evalCondition(c, viewer, owner, standardsMap));
  if (Array.isArray(cond.any)) return cond.any.some((c) => evalCondition(c, viewer, owner, standardsMap));
  if ("not" in cond) return !evalCondition(cond.not, viewer, owner, standardsMap);
  const subject = cond.subject ?? "viewer";
  const prof = subject === "viewer" ? viewer : owner;
  if (!prof) return false;
  const key = cond.target;
  const entry = prof.fields?.[key];
  const tv = entry?.values;
  if (!Array.isArray(tv) || tv.length === 0) return false;
  const def = buildDefs(prof, standardsMap).get(key);
  if (!def) return false;
  const op = cond.op;
  if (op === "exists") return true;
  const ctx = { viewer, owner };
  const r = evaluatePredicate(op, tv, def.type, cond.value, cond.quantifier ?? "any", ctx);
  return r.ok ? r.pass : false;
}

export function resolveAccessDetailed(access, defaultAccess, owner, viewer, standardsMap) {
  let current, source;
  if (access !== undefined) { current = access; source = "profile"; }
  else if (defaultAccess !== undefined) { current = defaultAccess; source = "standard-default"; }
  else { current = "no"; source = "default-no"; }
  const trace = [];
  let guard = 0;
  while (isPlainObject(current) && "when" in current) {
    if (++guard > MAX_COND_DEPTH + 2) { current = "no"; break; }
    const test = evalCondition(current.when, viewer, owner, standardsMap);
    const branch = test ? current.then : (current.else ?? "no");
    trace.push({ condition: current.when, result: test, branch });
    current = branch ?? "no";
  }
  return { effective: normalizeAccessDescriptor(current), trace, source, raw: current };
}

// ---------------------------------------------------------------------------
// Relations
// ---------------------------------------------------------------------------

export function normalizePair(a, b) {
  return String(a) <= String(b) ? [a, b] : [b, a];
}

export function relationBetween(relations, a, b) {
  if (a === null || a === undefined || b === null || b === undefined) return null;
  const [x, y] = normalizePair(a, b);
  return (relations ?? []).find((r) => r.a === x && r.b === y) ?? null;
}

export function relationState(relations, a, b) {
  return relationBetween(relations, a, b)?.state ?? "none";
}

// ---------------------------------------------------------------------------
// Filter evaluation
// ---------------------------------------------------------------------------

function evalLeaf(leaf, target, ctx, direction, defaultOnMissing, standardsMap) {
  const onMissing = leaf.onMissing ?? defaultOnMissing;
  const mapMissing = (why) => ({
    status: onMissing === "pass" ? "pass" : onMissing === "ignore" ? "ignored" : "fail",
    reason: why,
    missing: true,
  });
  const key = leaf.target;
  const def = buildDefs(target, standardsMap).get(key);
  if (!def || !target.fields || !(key in target.fields)) return mapMissing(`field "${key}" missing`);
  const entry = target.fields[key];
  if (!isPlainObject(entry)) return mapMissing(`field "${key}" malformed`);
  const r = resolveAccessDetailed(entry.access, fieldDefaultAccess(def), target, ctx.viewer, standardsMap);
  if (r.effective.mode === "no" || !r.effective.directions.includes(direction)) {
    return mapMissing(`not testable in ${direction} (${r.effective.mode}${r.trace.length ? ", conditional" : ""})`);
  }
  const tv = entry.values;
  if (!Array.isArray(tv) || tv.length === 0) return mapMissing("missing value");
  const ttype = def.type;
  if (leaf.op === "exists") return { status: "pass", reason: `${key} ${operatorLabel("exists").toLowerCase()}` };
  if (leaf.op === "count-gte" || leaf.op === "count-lte" || leaf.op === "count-between") {
    const res = evaluatePredicate(leaf.op, tv, ttype, leaf.value, "any", ctx);
    if (!res.ok) return mapMissing("incompatible operand");
    return { status: res.pass ? "pass" : "fail", reason: `${key} ${operatorLabel(leaf.op).toLowerCase()} ${JSON.stringify(leaf.value)} (count ${tv.length})` };
  }
  const res = evaluatePredicate(leaf.op, tv, ttype, leaf.value, leaf.quantifier ?? "any", ctx);
  if (!res.ok) return mapMissing(res.reason === "operand-missing" ? "operand missing" : "incompatible operand/type");
  const q = leaf.quantifier && leaf.quantifier !== "any" ? ` [${leaf.quantifier}]` : "";
  const operand = leaf.value === undefined ? "" : " " + JSON.stringify(leaf.value);
  return { status: res.pass ? "pass" : "fail", reason: `${key} ${operatorLabel(leaf.op).toLowerCase()}${operand}${q}` };
}

function evalNode(node, target, ctx, direction, defaultOnMissing, standardsMap) {
  if (Array.isArray(node.all)) {
    const children = node.all.map((c) => evalNode(c, target, ctx, direction, defaultOnMissing, standardsMap));
    let status;
    if (children.some((c) => c.status === "fail")) status = "fail";
    else if (children.every((c) => c.status === "ignored")) status = "ignored";
    else status = "pass";
    return { status, reason: "all of", children };
  }
  if (Array.isArray(node.any)) {
    const children = node.any.map((c) => evalNode(c, target, ctx, direction, defaultOnMissing, standardsMap));
    let status;
    if (children.some((c) => c.status === "pass")) status = "pass";
    else if (children.every((c) => c.status === "ignored")) status = "ignored";
    else status = "fail";
    return { status, reason: "any of", children };
  }
  if ("not" in node && isPlainObject(node.not)) {
    const child = evalNode(node.not, target, ctx, direction, defaultOnMissing, standardsMap);
    const status = child.status === "pass" ? "fail" : child.status === "fail" ? "pass" : "ignored";
    return { status, reason: "not", children: [child] };
  }
  return evalLeaf(node, target, ctx, direction, defaultOnMissing, standardsMap);
}

export function runFilters(seeker, candidate, standardsMap, direction) {
  const f = isPlainObject(seeker.filters) ? seeker.filters : {};
  const criteriaCfg = Array.isArray(f.criteria) ? f.criteria : [];
  const ctx = { self: seeker, viewer: seeker, owner: candidate };
  const details = [];
  const requiredFailed = [];
  const prefByGroup = new Map();
  criteriaCfg.forEach((node, i) => {
    if (!isPlainObject(node)) return;
    const level = node.level ?? "required";
    const id = typeof node.id === "string" && node.id.length > 0 ? node.id : `#${i + 1}`;
    const weight = typeof node.weight === "number" && Number.isFinite(node.weight) && node.weight > 0 ? node.weight : 1;
    const group = typeof node.group === "string" && node.group.length > 0 ? node.group : "default";
    const defaultOnMissing = level === "required" ? "fail" : "ignore";
    const res = evalNode(node, candidate, ctx, direction, defaultOnMissing, standardsMap);
    const detail = {
      id,
      hasId: typeof node.id === "string" && node.id.length > 0,
      level,
      status: res.status,
      reason: res.reason,
      children: res.children ?? null,
      missing: !!res.missing,
      node,
      ...(level === "preferred" ? { weight, group } : {}),
    };
    details.push(detail);
    if (level === "required") {
      if (res.status === "fail") requiredFailed.push(id);
    } else {
      if (!prefByGroup.has(group)) prefByGroup.set(group, []);
      prefByGroup.get(group).push({ status: res.status, weight, id });
    }
  });
  const groupsCfg = isPlainObject(f.groups) ? f.groups : {};
  const groups = {};
  const groupsBelow = [];
  let scoreNum = 0, scoreDen = 0;
  for (const [g, entries] of prefByGroup.entries()) {
    const applicable = entries.filter((e) => e.status !== "ignored");
    if (applicable.length === 0) continue;
    const totalW = applicable.reduce((s, e) => s + e.weight, 0);
    const passedW = applicable.filter((e) => e.status === "pass").reduce((s, e) => s + e.weight, 0);
    const gScore = totalW > 0 ? (100 * passedW) / totalW : 100;
    const cfg = isPlainObject(groupsCfg[g]) ? groupsCfg[g] : {};
    const weight = typeof cfg.weight === "number" && cfg.weight > 0 ? cfg.weight : 1;
    const threshold = typeof cfg.threshold === "number" ? cfg.threshold : 0;
    const met = gScore >= threshold;
    groups[g] = {
      name: g,
      score: gScore,
      threshold,
      met,
      weight,
      applicable: applicable.length,
      passed: applicable.filter((e) => e.status === "pass").length,
      ignored: entries.length - applicable.length,
    };
    if (!met) groupsBelow.push(g);
    scoreNum += weight * gScore;
    scoreDen += weight;
  }
  const score = scoreDen > 0 ? scoreNum / scoreDen : 100;
  const th = isPlainObject(f.thresholds) ? f.thresholds : {};
  return {
    direction,
    requiredFailed,
    requiredOk: requiredFailed.length === 0,
    groups,
    groupsBelow,
    score,
    thresholdForward: typeof th.forward === "number" ? th.forward : 0,
    criteria: details,
    hasCriteria: criteriaCfg.length > 0,
  };
}

export function evaluatePair(a, b, standardsMap) {
  const ta = isPlainObject(a.filters?.thresholds) ? a.filters.thresholds : {};
  const tb = isPlainObject(b.filters?.thresholds) ? b.filters.thresholds : {};
  const aFwd = typeof ta.forward === "number" ? ta.forward : 0;
  const aBwd = typeof ta.backward === "number" ? ta.backward : 0;
  const aMut = typeof ta.mutual === "number" ? ta.mutual : 0;
  const bFwd = typeof tb.forward === "number" ? tb.forward : 0;
  const bMut = typeof tb.mutual === "number" ? tb.mutual : 0;

  const fwdRun = runFilters(a, b, standardsMap, "forward");
  const forward = { ...fwdRun, threshold: aFwd, thresholdMet: fwdRun.score >= aFwd, incomingFloor: null, floorMet: null };
  forward.pass = forward.requiredOk && forward.groupsBelow.length === 0 && forward.thresholdMet;

  const bwdRun = runFilters(b, a, standardsMap, "backward");
  const backward = { ...bwdRun, threshold: bFwd, thresholdMet: bwdRun.score >= bFwd, incomingFloor: aBwd, floorMet: bwdRun.score >= aBwd };
  backward.pass = backward.requiredOk && backward.groupsBelow.length === 0 && backward.thresholdMet && backward.floorMet;

  const fwdM = runFilters(a, b, standardsMap, "mutual");
  const fwdMode = { ...fwdM, threshold: aFwd, thresholdMet: fwdM.score >= aFwd, incomingFloor: null, floorMet: null };
  fwdMode.pass = fwdMode.requiredOk && fwdMode.groupsBelow.length === 0 && fwdMode.thresholdMet;

  const bwdM = runFilters(b, a, standardsMap, "mutual");
  const bwdMode = { ...bwdM, threshold: bFwd, thresholdMet: bwdM.score >= bFwd, incomingFloor: aBwd, floorMet: bwdM.score >= aBwd };
  bwdMode.pass = bwdMode.requiredOk && bwdMode.groupsBelow.length === 0 && bwdMode.thresholdMet && bwdMode.floorMet;

  const mean = (fwdM.score + bwdM.score) / 2;
  const mutThreshold = Math.max(aMut, bMut);
  const mutual = {
    pass: fwdMode.pass && bwdMode.pass && mean >= mutThreshold,
    score: mean,
    threshold: mutThreshold,
    thresholdMet: mean >= mutThreshold,
    forwardMode: fwdMode,
    backwardMode: bwdMode,
    forwardThreshold: aFwd,
    incomingFloor: aBwd,
  };
  return { forward, backward, mutual };
}

// ---------------------------------------------------------------------------
// Projection & search
// ---------------------------------------------------------------------------

export function effectiveFieldAccess(owner, key, viewer, standardsMap) {
  const entry = owner?.fields?.[key];
  if (!isPlainObject(entry)) return null;
  const def = buildDefs(owner, standardsMap).get(key) ?? null;
  const r = resolveAccessDetailed(entry.access, fieldDefaultAccess(def), owner, viewer, standardsMap);
  return { key, entry, def, ...r };
}

export function isRevealed(effective, viewer, owner, standardsMap, relations) {
  if (!effective || effective.mode !== "match-only") return false;
  if (!viewer) return false;
  if (viewer.id === owner.id) return true;
  if (effective.revealOn === "mutual-accept") {
    return relationState(relations, viewer.id, owner.id) === "matched";
  }
  if (effective.revealOn === "mutual-match") {
    try {
      return evaluatePair(viewer, owner, standardsMap).mutual.pass;
    } catch {
      return false;
    }
  }
  return false;
}

export function isTestable(owner, key, viewer, standardsMap, direction) {
  const entry = owner?.fields?.[key];
  if (!isPlainObject(entry)) return false;
  const def = buildDefs(owner, standardsMap).get(key);
  if (!def) return false;
  const r = resolveAccessDetailed(entry.access, fieldDefaultAccess(def), owner, viewer, standardsMap);
  if (r.effective.mode === "no") return false;
  return r.effective.directions.includes(direction);
}

function hiddenReasonFor(eff, viewer, owner, standardsMap, relations, source, trace) {
  if (eff.mode === "matching-filters") {
    return {
      kind: "matching-filters",
      text: `matching-filters: never displayed; filterable in ${eff.directions.length ? eff.directions.join(", ") : "no direction"}`,
    };
  }
  if (eff.mode === "match-only") {
    if (eff.revealOn === "mutual-accept") return { kind: "match-only-locked", text: "match-only: unlocks on mutual accept (not matched yet)" };
    if (eff.revealOn === "mutual-match") return { kind: "match-only-locked", text: "match-only: unlocks on mutual match (mutual evaluation does not pass)" };
    return { kind: "match-only-locked", text: `match-only: unknown unlock policy "${eff.revealOn}" fails closed` };
  }
  if (trace.length > 0) return { kind: "conditional-no", text: "conditional access resolved to no" };
  if (source === "standard-default") return { kind: "no", text: "no: standard default access (hidden)" };
  if (source === "default-no") return { kind: "no", text: "no: default access when unset (hidden)" };
  return { kind: "no", text: "no: private (owner only)" };
}

export function projectDetailed(viewer, owner, standardsMap, relations = []) {
  const defs = buildDefs(owner, standardsMap);
  const isSelf = !!viewer && viewer.id === owner.id;
  const visible = [];
  const hidden = [];
  for (const [key, entry] of Object.entries(owner.fields ?? {})) {
    if (!isPlainObject(entry)) continue;
    const def = defs.get(key) ?? null;
    const values = Array.isArray(entry.values) ? entry.values : [];
    if (isSelf) {
      visible.push({ key, values, def, source: "self", trace: [], resolved: null, rawAccess: entry.access });
      continue;
    }
    const r = resolveAccessDetailed(entry.access, fieldDefaultAccess(def), owner, viewer, standardsMap);
    const eff = r.effective;
    const base = { key, values, def, source: r.source, trace: r.trace, resolved: eff, rawAccess: entry.access };
    if (eff.mode === "yes") {
      visible.push(base);
    } else if (eff.mode === "match-only") {
      if (isRevealed(eff, viewer, owner, standardsMap, relations)) visible.push({ ...base, revealedBy: eff.revealOn });
      else hidden.push({ ...base, reason: hiddenReasonFor(eff, viewer, owner, standardsMap, relations, r.source, r.trace) });
    } else {
      hidden.push({ ...base, reason: hiddenReasonFor(eff, viewer, owner, standardsMap, relations, r.source, r.trace) });
    }
  }
  return { visible, hidden, isSelf, anonymous: !viewer };
}

export function project(viewer, owner, standardsMap, relations = []) {
  const { visible } = projectDetailed(viewer, owner, standardsMap, relations);
  const out = {};
  for (const f of visible) out[f.key] = f.values;
  return out;
}

export function queryMatchesDetailed(candidate, viewer, standardsMap, query) {
  const q = String(query ?? "").trim().toLowerCase();
  if (!q) return [];
  const defs = buildDefs(candidate, standardsMap);
  const matches = [];
  for (const [key, entry] of Object.entries(candidate.fields ?? {})) {
    if (!isPlainObject(entry)) continue;
    const def = defs.get(key);
    if (!def || !["text", "choice", "url"].includes(def.type)) continue;
    const r = resolveAccessDetailed(entry.access, fieldDefaultAccess(def), candidate, viewer, standardsMap);
    if (r.effective.mode !== "yes") continue;
    if (!Array.isArray(entry.values)) continue;
    const values = entry.values.filter((v) => typeof v === "string" && v.toLowerCase().includes(q));
    if (values.length > 0) matches.push({ key, label: def.label ?? null, type: def.type, values });
  }
  return matches;
}

export function queryMatchesProfile(candidate, viewer, standardsMap, query) {
  if (!String(query ?? "").trim()) return true;
  return queryMatchesDetailed(candidate, viewer, standardsMap, query).length > 0;
}

export function summarizeRunFailure(run, label = "run") {
  if (!run) return "";
  const parts = [];
  if (!run.requiredOk) parts.push(`required failed: ${run.requiredFailed.join(", ")}`);
  if (run.groupsBelow && run.groupsBelow.length > 0) parts.push(`group threshold failed: ${run.groupsBelow.join(", ")}`);
  if (run.thresholdMet === false) parts.push(`score ${formatScore(run.score)} < threshold ${formatScore(run.threshold)}`);
  if (run.floorMet === false) parts.push(`score ${formatScore(run.score)} < incoming floor ${formatScore(run.incomingFloor)}`);
  if (parts.length === 0) return `${label}: pass`;
  return `${label}: ${parts.join("; ")}`;
}

export function searchProfiles(viewer, profiles, standardsMap, relations, { query = "", mode = "forward" } = {}) {
  const results = [];
  const rejected = [];
  const hasQuery = String(query ?? "").trim().length > 0;
  for (const cand of profiles) {
    if (!cand || cand.id === viewer.id) continue;
    const rel = relationBetween(relations, viewer.id, cand.id);
    if (rel?.state === "blocked") {
      rejected.push({ id: cand.id, profile: cand, reasonKind: "blocked", reason: "blocked", queryOk: false, queryMatches: [] });
      continue;
    }
    let pair;
    try {
      pair = evaluatePair(viewer, cand, standardsMap);
    } catch (e) {
      rejected.push({ id: cand.id, profile: cand, reasonKind: "error", reason: `evaluation error: ${e.message}`, queryOk: false, queryMatches: [] });
      continue;
    }
    const verdict = mode === "mutual" ? pair.mutual : pair.forward;
    const queryMatches = queryMatchesDetailed(cand, viewer, standardsMap, query);
    const queryOk = !hasQuery || queryMatches.length > 0;
    const entry = { id: cand.id, profile: cand, score: verdict.score, pair, queryOk, queryMatches, relation: rel };
    if (verdict.pass && queryOk) results.push(entry);
    else {
      let reasonKind, reason;
      if (!verdict.pass) {
        reasonKind = mode;
        if (mode === "mutual") {
          reason = summarizeRunFailure(pair.mutual.forwardMode, "forward");
          reason += "; " + summarizeRunFailure(pair.mutual.backwardMode, "backward");
          if (pair.mutual.thresholdMet === false) reason += `; mutual mean ${formatScore(pair.mutual.score)} < ${formatScore(pair.mutual.threshold)}`;
        } else {
          reason = summarizeRunFailure(pair.forward, "forward");
        }
        if (!queryOk) reason += "; query has no match in searchable (public) fields";
      } else {
        reasonKind = "query";
        reason = `query has no match in searchable (public) fields`;
      }
      rejected.push({ ...entry, reasonKind, reason });
    }
  }
  results.sort((x, y) => y.score - x.score || String(x.id).localeCompare(String(y.id)));
  rejected.sort((x, y) => String(x.id).localeCompare(String(y.id)));
  return { results, rejected };
}
