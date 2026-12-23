import * as E from "./engine.js";

const NODE_KEYS = ["target", "op", "value", "quantifier", "onMissing", "all", "any", "not"];
const REF_OPS = new Set(["eq", "in", "gt", "gte", "lt", "lte", "contains", "starts-with", "ends-with", "matches"]);

export function operatorLabel(op) {
  return E.operatorLabel(op);
}

export function ensureFilters(profile) {
  if (!E.isPlainObject(profile.filters)) profile.filters = {};
  return profile.filters;
}

export function resolveNodePath(filters, path) {
  if (!E.isPlainObject(filters) || !Array.isArray(filters.criteria)) return null;
  const tokens = String(path ?? "").split(".");
  if (tokens.length === 0 || tokens[0] === "") return null;
  const topIdx = Number(tokens[0]);
  if (!Number.isInteger(topIdx) || topIdx < 0) return null;
  let parent = filters.criteria;
  let key = topIdx;
  let node = parent[topIdx];
  for (let i = 1; i < tokens.length; i++) {
    const tok = tokens[i];
    if (!E.isPlainObject(node)) return null;
    if (tok === "not") {
      parent = node;
      key = "not";
      node = node.not;
    } else if (tok === "all" || tok === "any") {
      const idx = Number(tokens[i + 1]);
      if (!Number.isInteger(idx) || idx < 0) return null;
      const arr = node[tok];
      parent = Array.isArray(arr) ? arr : null;
      key = idx;
      node = parent ? parent[idx] : undefined;
      i++;
    } else {
      return null;
    }
  }
  return { parent, key, node };
}

export function nodeKind(node) {
  if (!E.isPlainObject(node)) return "invalid";
  if ("all" in node) return "all";
  if ("any" in node) return "any";
  if ("not" in node) return "not";
  return "leaf";
}

export function isRefValue(v) {
  return E.isPlainObject(v) && typeof v.$ref === "string";
}

export function makeRef(field) {
  return { $ref: `self.${field}` };
}

export function refField(v) {
  if (!isRefValue(v)) return "";
  const i = v.$ref.indexOf(".");
  return i >= 0 ? v.$ref.slice(i + 1) : v.$ref;
}

export function operatorsForDef(def) {
  const all = Object.keys(E.OPERATORS);
  if (!def?.type) return all;
  return all.filter((op) => {
    const meta = E.OPERATORS[op];
    return meta.types === "all" || meta.types.includes(def.type);
  });
}

export function quantifierAllowed(op, def) {
  return !!E.OPERATORS[op]?.quantifier && def?.cardinality === "many";
}

export function defaultScalar(def) {
  const t = def?.type ?? "text";
  switch (t) {
    case "number":
      return typeof def?.constraints?.min === "number" ? def.constraints.min : 0;
    case "boolean":
      return false;
    case "choice":
      return Array.isArray(def?.options) && def.options.length > 0 ? def.options[0] : "";
    case "date":
      return "2000-01-01";
    case "datetime":
      return "2000-01-01T00:00:00Z";
    case "location":
      return { lat: 0, lng: 0 };
    default:
      return "";
  }
}

export function defaultOpForKey(key, def) {
  const type = def?.type;
  if (!type) return "exists";
  if (type === "number" || type === "date" || type === "datetime") return "gte";
  if (type === "choice" || type === "boolean") return "eq";
  if (type === "text" || type === "url") return "contains";
  if (type === "location") return "within-km";
  return "exists";
}

export function defaultRefFor(op, def, info = {}) {
  const selfKeys = info.selfKeys ?? [];
  if (selfKeys.length === 0) return undefined;
  const wanted = op === "within-km" ? "location" : def?.type;
  const preferred = info.preferredKey;
  if (preferred && selfKeys.includes(preferred) && (!wanted || info.defs?.get(preferred)?.type === wanted)) {
    return makeRef(preferred);
  }
  const key = selfKeys.find((k) => wanted && info.defs?.get(k)?.type === wanted) ?? selfKeys[0];
  return key ? makeRef(key) : undefined;
}

export function defaultOperand(op, def, info = {}) {
  const meta = E.OPERATORS[op];
  if (!meta || op === "exists") return undefined;
  if (op === "count-gte" || op === "count-lte") return 1;
  if (op === "count-between") return [1, 3];
  if (op === "between") {
    const type = def?.type ?? "number";
    if (type === "date") {
      const min = E.isValidDateStr(def?.constraints?.min) ? def.constraints.min : "2000-01-01";
      const max = E.isValidDateStr(def?.constraints?.max) ? def.constraints.max : "2030-12-31";
      return [min, max];
    }
    if (type === "datetime") {
      const min = E.isValidDateTimeStr(def?.constraints?.min) ? def.constraints.min : "2000-01-01T00:00:00Z";
      const max = E.isValidDateTimeStr(def?.constraints?.max) ? def.constraints.max : "2030-12-31T23:59:59Z";
      return [min, max];
    }
    const min = typeof def?.constraints?.min === "number" ? def.constraints.min : 0;
    const max = typeof def?.constraints?.max === "number" ? def.constraints.max : Math.max(min + 100, 100);
    return [min, max];
  }
  if (op === "in") {
    if (def?.type === "choice" && Array.isArray(def.options) && def.options.length > 0) return [def.options[0]];
    return [defaultScalar(def)];
  }
  if (op === "within-km") {
    const ref = defaultRefFor("within-km", def, info);
    if (ref) {
      const locKey = refField(ref);
      const selfDef = info.defs?.get(locKey);
      if (selfDef?.type === "location") return { near: ref, km: 50 };
    }
    return { near: { lat: 0, lng: 0 }, km: 50 };
  }

  if (REF_OPS.has(op) && ["gt", "gte", "lt", "lte", "eq"].includes(op)) return defaultScalar(def);
  if (REF_OPS.has(op) && ["contains", "starts-with", "ends-with", "matches"].includes(op)) return "";
  return undefined;
}

export function defaultLeafFor(key, def, info = {}) {
  const op = defaultOpForKey(key, def);
  const node = { target: key, op };
  const value = defaultOperand(op, def, { ...info, preferredKey: key });
  if (value !== undefined) node.value = value;
  return node;
}

export function defaultNestedLeaf(info = {}) {
  const keys = info.defs ? [...info.defs.keys()] : [];
  const key = keys.includes("age") ? "age" : keys[0] ?? "";
  return defaultLeafFor(key, info.defs?.get(key), info);
}

export function uniqueCriterionId(filters, base) {
  const used = new Set(
    (Array.isArray(filters?.criteria) ? filters.criteria : [])
      .map((c) => c?.id)
      .filter((x) => typeof x === "string")
  );
  const clean = String(base || "criterion").replace(/[^a-z0-9_-]+/gi, "-").toLowerCase() || "criterion";
  if (!used.has(clean)) return clean;
  let n = 2;
  while (used.has(`${clean}-${n}`)) n++;
  return `${clean}-${n}`;
}

export function newCriterion(filters, info = {}, level = "required") {
  const keys = info.defs ? [...info.defs.keys()] : [];
  const key = keys.includes("age") ? "age" : keys[0] ?? "";
  const def = info.defs?.get(key) ?? null;
  const leaf = defaultLeafFor(key, def, info);
  const base = key ? `${key}-${leaf.op}` : "criterion";
  return {
    id: uniqueCriterionId(filters, base),
    level: level === "preferred" ? "preferred" : "required",
    ...leaf,
  };
}

export function setOpValue(node, op, def, info = {}) {
  delete node.value;
  const value = defaultOperand(op, def, info);
  if (value !== undefined) node.value = value;
}

export function applyOpChange(node, op, def, info = {}) {
  node.op = op;
  if (!quantifierAllowed(op, def)) delete node.quantifier;
  setOpValue(node, op, def, { ...info, preferredKey: node.target });
  return node;
}

export function setLeafTarget(node, newKey, newDef, oldDef, info = {}) {
  node.target = newKey;
  const allowed = operatorsForDef(newDef);
  const typeChanged = (oldDef?.type ?? null) !== (newDef?.type ?? null);
  if (!node.op || !allowed.includes(node.op) || typeChanged) {
    node.op = defaultOpForKey(newKey, newDef);
    if (!quantifierAllowed(node.op, newDef)) delete node.quantifier;
    setOpValue(node, node.op, newDef, { ...info, preferredKey: newKey });
  } else if (node.quantifier !== undefined && !quantifierAllowed(node.op, newDef)) {
    delete node.quantifier;
  }
  return node;
}

export function setNodeKind(node, kind, info = {}) {
  const keys = info.defs ? [...info.defs.keys()] : [];
  const key = keys.includes("age") ? "age" : keys[0] ?? "";
  for (const k of NODE_KEYS) delete node[k];
  if (kind === "all" || kind === "any") {
    node[kind] = [defaultNestedLeaf(info)];
  } else if (kind === "not") {
    node.not = defaultNestedLeaf(info);
  } else {
    Object.assign(node, defaultLeafFor(key, info.defs?.get(key), info));
  }
  return node;
}

export function preferredGroupName(node) {
  if (!E.isPlainObject(node)) return null;
  if ((node.level ?? "required") !== "preferred") return null;
  return typeof node.group === "string" && node.group.length > 0 ? node.group : "default";
}

export function collectGroups(filters) {
  const declared = E.isPlainObject(filters?.groups) ? filters.groups : {};
  const order = [];
  const seen = new Set();
  const add = (name) => {
    if (!seen.has(name)) {
      seen.add(name);
      order.push(name);
    }
  };
  for (const name of Object.keys(declared)) add(name);
  const counts = new Map();
  const criteria = Array.isArray(filters?.criteria) ? filters.criteria : [];
  for (const node of criteria) {
    const name = preferredGroupName(node);
    if (!name) continue;
    add(name);
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return order.map((name) => ({
    name,
    declared: Object.prototype.hasOwnProperty.call(declared, name),
    cfg: E.isPlainObject(declared[name]) ? declared[name] : null,
    used: counts.get(name) ?? 0,
  }));
}

export function uniqueGroupName(filters) {
  const existing = new Set(collectGroups(filters).map((g) => g.name));
  let n = 1;
  while (existing.has(`group-${n}`)) n++;
  return `group-${n}`;
}

export function renameGroup(filters, oldName, newName) {
  if (!E.isPlainObject(filters)) return { ok: false, error: "Filters must be an object." };
  if (!newName) return { ok: false, error: "Group name cannot be empty." };
  if (oldName === "default") return { ok: false, error: "The default group cannot be renamed." };
  if (newName === "default") return { ok: false, error: "The name default is reserved for the implicit default group." };
  if (newName === oldName) return { ok: true };
  const groups = E.isPlainObject(filters.groups) ? filters.groups : null;
  if (groups && Object.prototype.hasOwnProperty.call(groups, newName)) {
    return { ok: false, error: `Group "${newName}" already exists.` };
  }
  if (groups && Object.prototype.hasOwnProperty.call(groups, oldName)) {
    groups[newName] = groups[oldName];
    delete groups[oldName];
  }
  const criteria = Array.isArray(filters.criteria) ? filters.criteria : [];
  for (const node of criteria) {
    if (E.isPlainObject(node) && (node.level ?? "required") === "preferred" && node.group === oldName) {
      node.group = newName;
    }
  }
  return { ok: true };
}

export function filterErrorScopes(filters) {
  const errors = [];
  E.validateFilters(filters ?? {}, "filters", errors);
  const scopes = {
    general: [],
    thresholds: [],
    groupsGeneral: [],
    criteriaGeneral: [],
    groups: new Map(),
    criteria: new Map(),
  };
  const groupNames = [...new Set(collectGroups(filters).map((g) => g.name))].sort((a, b) => b.length - a.length);
  const pushCriterion = (idx, msg) => {
    const k = String(idx);
    if (!scopes.criteria.has(k)) scopes.criteria.set(k, []);
    scopes.criteria.get(k).push(msg);
  };
  const pushGroup = (name, msg) => {
    if (!scopes.groups.has(name)) scopes.groups.set(name, []);
    scopes.groups.get(name).push(msg);
  };
  for (const raw of errors) {
    const s = String(raw);
    const m = /^filters\.criteria\[(\d+)\]/.exec(s);
    if (m) {
      pushCriterion(m[1], s);
      continue;
    }
    if (s.startsWith("filters.criteria")) {
      scopes.criteriaGeneral.push(s);
      continue;
    }
    if (s.startsWith("filters.thresholds")) {
      scopes.thresholds.push(s);
      continue;
    }
    if (s === "filters.groups" || s.startsWith("filters.groups:") || s.startsWith("filters.groups.")) {
      const found = groupNames.find((name) => {
        const prefix = `filters.groups.${name}`;
        return s === prefix || s.startsWith(prefix + ".") || s.startsWith(prefix + ":");
      });
      if (found) pushGroup(found, s);
      else scopes.groupsGeneral.push(s);
      continue;
    }
    scopes.general.push(s);
  }
  return scopes;
}
