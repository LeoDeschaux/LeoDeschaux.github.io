import * as E from "./engine.js";
import * as F from "./filters.js";
import * as U from "./ui.js";
import { esc, icon } from "./ui.js";

// ---------------------------------------------------------------------------
// Shared bits
// ---------------------------------------------------------------------------

export function getPersona(ctx) {
  return ctx.ui.personaId ? ctx.store.getProfile(ctx.ui.personaId) : null;
}

export function isAdmin(ctx) {
  return ctx.ui?.mode === "admin";
}

export function canEditProfile(ctx, id) {
  if (!id) return false;
  if (isAdmin(ctx)) return true;
  return ctx.ui?.personaId === id;
}

export function sortedProfiles(store) {
  return [...store.profiles].sort((a, b) => U.displayName(a).localeCompare(U.displayName(b)) || String(a.id).localeCompare(String(b.id)));
}

export function profileErrors(ctx, profile) {
  try {
    return E.validateProfile(profile, ctx.store.standardsMap);
  } catch (e) {
    return [`validation crashed: ${e.message}`];
  }
}

export function typeLabel(def) {
  if (!def) return "no definition";
  return `${def.type}${def.cardinality === "many" ? "[]" : ""}`;
}

function constraintHint(def) {
  const c = def?.constraints ?? {};
  const parts = [];
  if (def?.cardinality === "many") {
    if (c.minItems !== undefined) parts.push(`min ${c.minItems} values`);
    if (c.maxItems !== undefined) parts.push(`max ${c.maxItems} values`);
  }
  if (def?.type === "number") {
    if (c.integer) parts.push("integer");
    if (c.min !== undefined) parts.push(`min ${c.min}`);
    if (c.max !== undefined) parts.push(`max ${c.max}`);
  }
  if (def?.type === "text" || def?.type === "url") {
    if (c.minLength !== undefined) parts.push(`minLength ${c.minLength}`);
    if (c.maxLength !== undefined) parts.push(`maxLength ${c.maxLength}`);
    if (c.pattern) parts.push(`pattern /${c.pattern}/`);
  }
  if (c.allowedMime) parts.push(`mime: ${c.allowedMime.join(", ")}`);
  if (c.maxBytes !== undefined) parts.push(`maxBytes ${c.maxBytes}`);
  return parts.join(", ");
}

export function standardTags(profile) {
  const refs = Array.isArray(profile.standards) ? profile.standards : [];
  return refs.map((r) => `<span class="tag mono">${esc(r)}</span>`).join("");
}

export function notFoundView(ctx, what = "Profile") {
  const admin = isAdmin(ctx);
  return `<section class="view"><div class="section">
    <h1>${esc(what)} not found</h1>
    <p class="page-sub">It may have been deleted or renamed.</p>
    <div class="actions"><a class="btn" href="${admin ? "#/profiles" : "#/search"}">${icon("arrowLeft", 14)} ${admin ? "Back to profiles" : "Back to Search"}</a></div>
  </div></section>`;
}

// ---------------------------------------------------------------------------
// Profiles table
// ---------------------------------------------------------------------------

function firstPhotoSrc(visibleFields) {
  const fields = Array.isArray(visibleFields)
    ? visibleFields.filter((f) => f?.def?.type === "image" && Array.isArray(f.values))
    : [];
  const field = fields.find((f) => f.key === "photo") ?? fields[0];
  if (!field) return null;
  for (const value of field.values) {
    if (value && typeof value === "object" && typeof value.src === "string" && value.src.trim() !== "") return value.src;
  }
  return null;
}

function projectedPhotoSrc(profile, viewer, store) {
  try {
    const pd = E.projectDetailed(viewer, profile, store.standardsMap, store.relations);
    return firstPhotoSrc(pd.visible);
  } catch {
    return null;
  }
}

export function profilesTableHTML(ctx) {
  const { store, ui } = ctx;
  const persona = getPersona(ctx);
  const admin = isAdmin(ctx);
  const createLabel = admin ? "New profile" : "Create account";
  const q = (ui.profileFilter ?? "").trim().toLowerCase();
  let profiles = sortedProfiles(store);
  if (q) {
    profiles = profiles.filter((p) => {
      const defs = E.buildDefs(p, store.standardsMap);
      const hay = [p.id, U.displayName(p), ...(p.standards ?? [])];
      for (const [k, entry] of Object.entries(p.fields ?? {})) {
        hay.push(k, defs.get(k)?.label ?? "", U.valueSummary(entry?.values, defs.get(k)));
      }
      return hay.join(" ").toLowerCase().includes(q);
    });
  }
  if (store.profiles.length === 0) {
    return `<div class="empty"><p>No profiles yet.</p><a class="btn primary" href="#/new">${icon("plus", 14)} ${createLabel}</a></div>`;
  }
  if (profiles.length === 0) {
    return `<div class="empty"><p>No profiles match “${esc(q)}”.</p></div>`;
  }
  const rows = profiles.map((p) => {
    const errors = profileErrors(ctx, p);
    const defs = E.buildDefs(p, store.standardsMap);
    const entries = Object.entries(p.fields ?? {});
    const acting = persona && persona.id === p.id;
    let visibleCount, hiddenCount;
    try {
      const pd = E.projectDetailed(persona, p, store.standardsMap, store.relations);
      visibleCount = pd.visible.length;
      hiddenCount = pd.hidden.length;
    } catch {
      visibleCount = entries.length;
      hiddenCount = 0;
    }
    const previewValues = entries.slice(0, 3).map(([key, entry]) => {
      const def = defs.get(key) ?? null;
      return U.truncate(U.valueSummary(entry?.values, def), 28);
    }).filter((s) => s && s !== "No value").join(", ");
    let visibilityText;
    if (acting) visibilityText = `Owner view, all ${entries.length}`;
    else if (persona) visibilityText = `${visibleCount} of ${entries.length} visible`;
    else visibilityText = `Public view, ${visibleCount} of ${entries.length}`;
    const pEnc = encodeURIComponent(p.id);
    return `<tr>
      <td>
        <div class="name-cell">
          ${U.profileAvatarHTML(p, projectedPhotoSrc(p, persona, store), "sm")}
          <div class="name-main">
            <a class="name" href="#/profile/${pEnc}">${esc(U.displayName(p))}</a>
            <span class="pid">${esc(p.id)}</span>
          </div>
          ${acting ? `<span class="tag info">Acting</span>` : ""}
        </div>
      </td>
      <td class="col-optional">
        <div>${entries.length} field${entries.length === 1 ? "" : "s"}</div>
        ${previewValues ? `<div class="muted small preview-line">${esc(previewValues)}</div>` : ""}
      </td>
      <td class="col-optional">${standardTags(p)}</td>
      <td>${visibilityText}${!acting && hiddenCount ? `<div class="muted small">${hiddenCount} hidden</div>` : ""}</td>
      <td>${U.validityBadge(errors)}</td>
      <td class="actions-cell">
        <div class="row-actions">
          <a class="btn sm" href="#/profile/${pEnc}">Open</a>
          ${canEditProfile(ctx, p.id) ? `<a class="btn sm ghost" href="#/profile/${pEnc}/edit">Edit</a>` : ""}
          ${acting ? `<span class="btn sm ghost row-actions-spacer" aria-hidden="true">Act as</span>` : `<button class="btn sm ghost" data-action="act-as" data-id="${esc(p.id)}">Act as</button>`}
          ${admin ? `<button class="icon-btn sm ghost" data-action="duplicate-profile" data-id="${esc(p.id)}" title="Duplicate profile" aria-label="Duplicate ${esc(U.displayName(p))}">${icon("copy", 14)}</button>` : ""}
        </div>
      </td>
    </tr>`;
  }).join("");
  return `<div class="table-wrap"><table class="data-table profiles-table">
    <thead><tr>
      <th>Profile</th>
      <th class="col-optional">Fields</th>
      <th class="col-optional">Standards</th>
      <th>Visible</th>
      <th>Status</th>
      <th class="actions-head">Actions</th>
    </tr></thead>
    <tbody>${rows}</tbody>
  </table></div>`;
}

export function profilesView(ctx) {
  const { store, ui } = ctx;
  const admin = isAdmin(ctx);
  return `<section class="view">
    <div class="page-head">
      <h1>Profiles <span class="count">${store.profiles.length}</span></h1>
      <div class="actions">
        ${admin ? `<button class="btn" data-action="import-profile">${icon("upload", 15)} Import JSON</button>
        <button class="btn" data-action="reset-workspace" title="Restore examples and clear relations">${icon("refresh", 15)} Reset workspace</button>` : ""}
        <a class="btn primary" href="#/new">${icon("plus", 15)} ${admin ? "New profile" : "Create account"}</a>
      </div>
    </div>
    <div class="toolbar">
      <div class="toolbar-field">
        <label class="field-label" for="profile-filter">Filter profiles</label>
        <input id="profile-filter" class="input" data-bind="profile-filter" placeholder="Name, id or field value" value="${esc(ui.profileFilter ?? "")}" autocomplete="off">
      </div>
    </div>
    <div id="profile-grid" class="section section-flush">${profilesTableHTML(ctx)}</div>
  </section>`;
}

// ---------------------------------------------------------------------------
// Editor
// ---------------------------------------------------------------------------

export function validationBannerHTML(errors) {
  if (!errors || errors.length === 0) return `<div class="banner ok"><div><strong>Profile is valid.</strong> All standard constraints and filter rules pass.</div></div>`;
  return `<div class="banner danger"><div><strong>${errors.length} validation error${errors.length > 1 ? "s" : ""}.</strong> The profile is saved and evaluated on a best-effort basis.${U.renderErrorList(errors)}</div></div>`;
}

function scalarFieldEditorHTML(profile, key, entry, def) {
  const type = def.type;
  const card = def.cardinality ?? "one";
  const vals = Array.isArray(entry.values) ? entry.values : [];
  const isMany = card === "many";
  const rows = [];
  const count = isMany ? vals.length : 1;
  for (let i = 0; i < count; i++) {
    const has = i < vals.length;
    const v = has ? vals[i] : undefined;
    let input;
    if (type === "choice") {
      const opts = Array.isArray(def.options) ? def.options : [];
      const emptyOpt = isMany ? "" : `<option value="" ${has ? "" : "selected"}>no value</option>`;
      input = `<select class="input" data-edit="scalar-select" data-key="${esc(key)}" data-index="${i}" data-vtype="choice" data-card="${card}" aria-label="${esc(key)} value ${i + 1}">${emptyOpt}${opts.map((o) => `<option value="${esc(o)}" ${v === o ? "selected" : ""}>${esc(U.lowerFirst(o))}</option>`).join("")}</select>`;
    } else if (type === "boolean") {
      const emptyOpt = isMany ? "" : `<option value="" ${has ? "" : "selected"}>no value</option>`;
      input = `<select class="input" data-edit="scalar-select" data-key="${esc(key)}" data-index="${i}" data-vtype="boolean" data-card="${card}" aria-label="${esc(key)} value ${i + 1}">${emptyOpt}<option value="true" ${v === true ? "selected" : ""}>true</option><option value="false" ${v === false ? "selected" : ""}>false</option></select>`;
    } else {
      const inputType = type === "number" ? "number" : type === "date" ? "date" : "text";
      const step = type === "number" ? (def.constraints?.integer ? "1" : "any") : undefined;
      const placeholder = type === "datetime" ? "2026-12-23T10:00:00Z" : type === "url" ? "https://example.org" : type === "text" ? `${def.label ?? key}` : "";
      input = `<input class="input" type="${inputType}" ${step ? `step="${step}"` : ""} ${type === "number" && def.constraints?.min !== undefined ? `min="${def.constraints.min}"` : ""} ${type === "number" && def.constraints?.max !== undefined ? `max="${def.constraints.max}"` : ""} placeholder="${esc(placeholder)}" data-edit="scalar" data-key="${esc(key)}" data-index="${i}" data-vtype="${esc(type)}" data-card="${card}" value="${esc(v === undefined || v === null ? "" : v)}" autocomplete="off" aria-label="${esc(key)} value ${i + 1}">`;
    }
    const removeBtn = isMany ? `<button type="button" class="icon-btn sm danger-text" data-action="remove-value" data-key="${esc(key)}" data-index="${i}" title="Remove value" aria-label="Remove value ${i + 1}">${icon("x", 13)}</button>` : "";
    rows.push(`<div class="value-row">${input}${removeBtn}</div>`);
  }
  const hint = constraintHint(def);
  const addBtn = isMany ? `<button type="button" class="btn sm" data-action="add-value" data-key="${esc(key)}">${icon("plus", 13)} Add value</button>` : "";
  return `<div class="scalar-editor">${rows.join("")}${addBtn}</div>${hint ? `<p class="hint small">${esc(hint)}</p>` : ""}`;
}

function complexFieldEditorHTML(profile, key, entry, def) {
  const vals = Array.isArray(entry.values) ? entry.values : [];
  const hint = constraintHint(def);
  const jsonHint = def.type === "location"
    ? `JSON array of location objects: [{ "lat": 45.764, "lng": 4.8357, "precisionKm": 5 }]`
    : `JSON array of media objects: [{ "src": "photos/me.jpg", "alt": "Description" }]`;
  const text = JSON.stringify(vals, null, 2);
  const rows = Math.min(12, Math.max(4, text.split("\n").length + 1));
  return `<textarea class="input json-input" data-edit="json-values" data-key="${esc(key)}" rows="${rows}" spellcheck="false" placeholder="${esc(jsonHint)}" aria-label="${esc(key)} JSON values">${esc(text)}</textarea>
    <p class="hint small">${esc(jsonHint)}${hint ? `. ${esc(hint)}` : ""}</p>`;
}

function valueEditorHTML(profile, key, entry, def) {
  if (!def) return `<div class="row-error">No field definition available. Missing type or standard.</div>`;
  const scalarTypes = ["text", "url", "date", "datetime", "number", "choice", "boolean"];
  if (def.type === "choice" && (!Array.isArray(def.options) || def.options.length === 0)) {
    return `<div class="row-error">Choice field has no options defined.</div>`;
  }
  if (scalarTypes.includes(def.type)) return scalarFieldEditorHTML(profile, key, entry, def);
  return complexFieldEditorHTML(profile, key, entry, def);
}

function fieldRowHTML(ctx, profile, key, entry, def) {
  const isStd = def?.source === "standard";
  const required = isStd && def.required === true;
  const label = def?.label ?? "";
  const d = U.describeRawAccess(entry, def);
  return `<div class="field-row" data-field-row="${esc(key)}">
    <div class="fr-head">
      <div class="fr-title"><code class="fr-key">${esc(key)}</code>${label ? `<span class="fr-label">${esc(label)}</span>` : ""}</div>
      <div class="fr-badges">
        <span class="tag mono">${esc(typeLabel(def))}</span>
        ${isStd ? `<span class="tag mono">${esc(def.standardRef)}</span>` : `<span class="tag">Inline</span>`}
        ${required ? `<span class="tag warn">Required</span>` : ""}
      </div>
      <button type="button" class="icon-btn sm danger-text" data-action="remove-field" data-key="${esc(key)}" title="Remove field from profile" aria-label="Remove field ${esc(key)}">${icon("trash", 14)}</button>
    </div>
    <div class="fr-body">
      <div class="fr-values">
        <div class="field-label">Values</div>
        ${valueEditorHTML(profile, key, entry, def)}
        <div class="row-error" data-row-error="${esc(key)}"></div>
      </div>
      <div class="fr-access">
        <div class="field-label">Access</div>
        <button type="button" class="access-btn" data-action="open-access" data-key="${esc(key)}" title="Edit access descriptor">
          ${U.accessBadgeHTML(entry, def)}
          <span class="ab-detail">${esc(d.detail)}</span>
        </button>
      </div>
    </div>
  </div>`;
}

function filtersCheatSheet() {
  const opRows = Object.entries(E.OPERATORS).map(([op, m]) => `<tr>
    <td>${esc(E.operatorLabel(op))}</td>
    <td>${esc(m.operand)}</td>
    <td>${esc(Array.isArray(m.types) ? m.types.join(", ") : m.types)}</td>
    <td>${m.quantifier ? "any, all, none" : "Not allowed"}</td>
    <td>${esc(m.help)}</td>
  </tr>`).join("");
  return `<details class="cheat">
    <summary>Filter syntax reference</summary>
    <div class="cheat-body">
      <p><code>filters</code> is an object: <code>{ thresholds?: { forward?, backward?, mutual? }, groups?: { name: { weight?, threshold? } }, criteria?: [ ] }</code>. A criterion is either a leaf (<code>target</code>, <code>op</code>, <code>value</code>, optional <code>quantifier</code>, optional <code>onMissing</code>) or a combinator (<code>all</code>, <code>any</code>, <code>not</code>). Top-level criteria take <code>id</code>, <code>level</code> (<code>required</code> by default, or <code>preferred</code>), and for preferred criteria also <code>weight</code> (default 1) and <code>group</code> (default "default"). <code>target</code> is always a field key on the other profile. <code>$ref</code> in filters may only be <code>self.&lt;field&gt;</code>. Operator names in this reference use the same full labels as the editor; the saved JSON keeps the short operator codes.</p>
      <div class="table-wrap"><table class="data-table compact">
        <thead><tr><th>Operator</th><th>Value</th><th>Target types</th><th>Quantifier</th><th>Meaning</th></tr></thead>
        <tbody>${opRows}</tbody>
      </table></div>
    </div>
  </details>`;
}

function availableStandardFields(profile, store) {
  const refs = Array.isArray(profile.standards) ? profile.standards : [];
  const out = [];
  for (const ref of refs) {
    const std = store.standardsMap.get(ref);
    if (!std?.fields) continue;
    for (const [key, def] of Object.entries(std.fields)) {
      if (Object.prototype.hasOwnProperty.call(profile.fields ?? {}, key)) continue;
      out.push({ key, def, ref });
    }
  }
  return out;
}

function editFieldsTabHTML(ctx, profile, errors) {
  const { store } = ctx;
  const admin = isAdmin(ctx);
  const defs = E.buildDefs(profile, store.standardsMap);
  const refs = Array.isArray(profile.standards) ? profile.standards : [];
  const rows = Object.entries(profile.fields ?? {}).map(([key, entry]) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      return `<div class="field-row">
        <div class="fr-head">
          <div class="fr-title"><code class="fr-key">${esc(key)}</code><span class="tag danger">Invalid entry</span></div>
          <button type="button" class="icon-btn sm danger-text" data-action="remove-field" data-key="${esc(key)}" title="Remove field from profile">${icon("trash", 14)}</button>
        </div>
        <div class="row-error">Field entry must be an object. Found ${esc(JSON.stringify(entry))}.${admin ? " Fix it under Raw JSON or remove the field." : " Remove the field."}</div>
      </div>`;
    }
    return fieldRowHTML(ctx, profile, key, entry, defs.get(key) ?? null);
  }).join("");
  const availableStdFields = availableStandardFields(profile, store);
  return `<div id="validation-banner">${validationBannerHTML(errors)}</div>
    <section class="section">
      <div class="section-head"><h2>Fields <span class="count">${Object.keys(profile.fields ?? {}).length}</span></h2><span class="meta">Changes save automatically</span></div>
      <div class="fields-editor">
        ${rows || `<p class="empty-note">No fields yet. Add a standard field or create a custom field below.</p>`}
      </div>
      <div class="add-field-bar">
        <button type="button" class="btn" data-action="open-standard-field" ${availableStdFields.length === 0 ? "disabled" : ""}>${icon("plus", 14)} Add standard field</button>
        <button type="button" class="btn" data-action="open-custom-field">${icon("plus", 14)} Custom field</button>
      </div>
      <p class="hint">Standard fields inherit type, constraints, requiredness and default access from their standard. Custom fields are declared inline with a type and cannot be required. Open an access badge to edit visibility, directions, reveal policy or conditional rules.</p>
    </section>`;
}

function editProfileTabHTML(ctx, profile, errors) {
  const { store } = ctx;
  const admin = isAdmin(ctx);
  const refs = Array.isArray(profile.standards) ? profile.standards : [];
  const stdChecks = store.standards.map((std) => {
    const ref = `${std.id}@${std.version}`;
    const checked = refs.includes(ref);
    return `<label class="check-chip${checked ? " checked" : ""}"><input type="checkbox" data-edit="standard-toggle" value="${esc(ref)}" ${checked ? "checked" : ""}><span><strong>${esc(ref)}</strong><span class="muted small">${esc(std.title ?? "")}</span></span></label>`;
  }).join("");
  return `<div id="validation-banner">${validationBannerHTML(errors)}</div>
    <section class="section">
      <div class="section-head"><h2>Profile</h2></div>
      <div class="form-field">
        <span class="field-label">Profile ID</span>
        <div><code class="pid">${esc(profile.id)}</code>${admin ? ` <span class="hint-inline">Rename under Raw JSON if needed. Relations are remapped.</span>` : ""}</div>
      </div>
      <div class="form-field">
        <span class="field-label">Standards</span>
        <div class="check-list">${stdChecks}</div>
        <p class="hint">Ticking a standard unlocks its fields in the Fields tab. Removing a standard turns its fields into inline definitions, which then need an inline type to stay valid.</p>
      </div>
    </section>`;
}

function filterInputValue(v) {
  if (v === undefined || v === null) return "";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

function collectCriteriaTargets(filters) {
  const out = new Set();
  const walk = (node) => {
    if (!E.isPlainObject(node)) return;
    if (typeof node.target === "string" && node.target) out.add(node.target);
    if (Array.isArray(node.all)) node.all.forEach(walk);
    if (Array.isArray(node.any)) node.any.forEach(walk);
    if (node.not !== undefined) walk(node.not);
  };
  if (Array.isArray(filters?.criteria)) filters.criteria.forEach(walk);
  return out;
}

function filterScalarControlHTML({ edit, selectEdit = "crit-select-value", path, index, bound, type, value, def, ariaLabel }) {
  const vt = type ?? def?.type ?? "text";
  const attrs = `data-path="${esc(path)}"${index !== undefined ? ` data-index="${index}"` : ""}${bound !== undefined ? ` data-bound="${bound}"` : ""}`;
  const aria = ariaLabel ? ` aria-label="${esc(ariaLabel)}"` : "";
  if (vt === "choice") {
    const opts = Array.isArray(def?.options) ? def.options : [];
    const cur = value === undefined || value === null ? "" : String(value);
    const extra = cur !== "" && !opts.includes(cur) ? `<option value="${esc(cur)}" selected>${esc(U.lowerFirst(cur))} (current)</option>` : "";
    const blank = `<option value="" ${cur === "" ? "selected" : ""}>${opts.length ? "choose an option" : "no options"}</option>`;
    return `<select class="input" data-filter-edit="${selectEdit}" ${attrs} data-vtype="choice"${aria}>${blank}${opts.map((o) => `<option value="${esc(o)}" ${o === cur ? "selected" : ""}>${esc(U.lowerFirst(o))}</option>`).join("")}${extra}</select>`;
  }
  if (vt === "boolean") {
    const cur = value === true ? "true" : value === false ? "false" : "";
    return `<select class="input" data-filter-edit="${selectEdit}" ${attrs} data-vtype="boolean"${aria}>
      <option value="" ${cur === "" ? "selected" : ""}>choose true or false</option>
      <option value="true" ${cur === "true" ? "selected" : ""}>true</option>
      <option value="false" ${cur === "false" ? "selected" : ""}>false</option>
    </select>`;
  }
  if (!["text", "url", "number", "date", "datetime"].includes(vt)) {
    const jsonText = value === undefined || value === null ? "" : JSON.stringify(value);
    return `<input class="input json-input" type="text" data-filter-edit="${edit}" ${attrs} data-vtype="json" value="${esc(jsonText)}" placeholder="JSON value"${aria}>`;
  }
  if (vt === "number") {
    const isInt = def?.constraints?.integer === true;
    const step = isInt ? "1" : "any";
    const minAttr = typeof def?.constraints?.min === "number" ? ` min="${def.constraints.min}"` : "";
    const maxAttr = typeof def?.constraints?.max === "number" ? ` max="${def.constraints.max}"` : "";
    const placeholder = bound === 0 ? "Min" : bound === 1 ? "Max" : "";
    return `<input class="input" type="number" step="${step}"${minAttr}${maxAttr} data-filter-edit="${edit}" ${attrs} data-vtype="number" value="${esc(filterInputValue(value))}" placeholder="${placeholder}"${aria}>`;
  }
  if (vt === "date") {
    return `<input class="input" type="date" data-filter-edit="${edit}" ${attrs} data-vtype="date" value="${esc(filterInputValue(value))}"${aria}>`;
  }
  if (vt === "datetime") {
    return `<input class="input" type="text" data-filter-edit="${edit}" ${attrs} data-vtype="datetime" value="${esc(filterInputValue(value))}" placeholder="2026-12-23T10:00:00Z"${aria}>`;
  }
  if (vt === "url") {
    return `<input class="input" type="text" data-filter-edit="${edit}" ${attrs} data-vtype="url" value="${esc(filterInputValue(value))}" placeholder="https://example.org"${aria}>`;
  }
  const placeholder = edit === "crit-value" && def?.label ? def.label : "";
  return `<input class="input" type="text" data-filter-edit="${edit}" ${attrs} data-vtype="text" value="${esc(filterInputValue(value))}" placeholder="${esc(placeholder)}"${aria}>`;
}

function critRefSelectHTML(value, path, purpose, info) {
  const cur = F.refField(value);
  const keys = [...info.selfKeys];
  if (cur && !keys.includes(cur)) keys.unshift(cur);
  const opts = keys.map((k) => {
    const def = info.defs.get(k);
    const label = def?.label ? `${U.lowerFirst(def.label)} (${k}), ${typeLabel(def)}` : `${k}${def ? `, ${typeLabel(def)}` : ""}`;
    return `<option value="${esc(k)}" ${k === cur ? "selected" : ""}>${esc(label)}</option>`;
  }).join("");
  const purposeAttr = purpose === "near" ? ` data-purpose="near"` : "";
  return `<div class="value-row"><select class="input" data-filter-edit="crit-ref" data-path="${esc(path)}"${purposeAttr} aria-label="My profile field">${opts || `<option value="">no fields on this profile</option>`}</select></div>
    <p class="hint small">Reads <code>${esc(value.$ref)}</code> from this profile at evaluation time.</p>`;
}

function critInEditorHTML(node, path, def, info) {
  const vals = Array.isArray(node.value) ? node.value : [];
  if (def?.type === "choice" && Array.isArray(def.options) && def.options.length > 0) {
    const extra = [];
    for (const v of vals) {
      if (typeof v === "string" && !def.options.includes(v) && !extra.includes(v)) extra.push(v);
    }
    const all = [...def.options, ...extra];
    return `<div class="chip-set">${all.map((o) => `<label class="check-chip${vals.includes(o) ? " checked" : ""}"><input type="checkbox" data-filter-edit="crit-in-chip" data-path="${esc(path)}" value="${esc(o)}" ${vals.includes(o) ? "checked" : ""}><span>${esc(o)}</span></label>`).join("")}</div>
      ${vals.length === 0 ? `<p class="hint small">Select at least one option.</p>` : ""}`;
  }
  const rows = vals.map((v, i) => `<div class="value-row">
      ${filterScalarControlHTML({ edit: "crit-in-item", selectEdit: "crit-in-item-select", path, index: i, type: def?.type ?? "text", value: v, def, ariaLabel: `Value ${i + 1}` })}
      <button type="button" class="icon-btn sm danger-text" data-action="remove-crit-item" data-path="${esc(path)}" data-index="${i}" title="Remove value" aria-label="Remove value ${i + 1}">${icon("x", 13)}</button>
    </div>`).join("");
  return `<div class="value-list">${rows || `<p class="hint small">No values yet. Add at least one value.</p>`}<button type="button" class="btn sm" data-action="add-crit-item" data-path="${esc(path)}">${icon("plus", 13)} Add value</button></div>`;
}

function critWithinKmHTML(node, path, def, info) {
  const val = E.isPlainObject(node.value) ? node.value : {};
  const near = val.near;
  const nearIsRef = F.isRefValue(near);
  const mode = nearIsRef ? "ref" : "literal";
  const locKeys = info.selfKeys.filter((k) => info.defs.get(k)?.type === "location");
  const baseKeys = locKeys.length > 0 ? locKeys : info.selfKeys;
  const curRef = nearIsRef ? F.refField(near) : "";
  const keys = [...baseKeys];
  if (curRef && !keys.includes(curRef)) keys.unshift(curRef);
  const canRef = info.selfKeys.length > 0;
  const modeSelect = `<select class="input near-mode" data-filter-edit="crit-near-mode" data-path="${esc(path)}" aria-label="Near source">
    <option value="literal" ${mode === "literal" ? "selected" : ""}>coordinates</option>
    <option value="ref" ${mode === "ref" ? "selected" : ""} ${canRef ? "" : "disabled"}>my profile field</option>
  </select>`;
  let nearControl;
  if (nearIsRef) {
    nearControl = `<select class="input near-ref" data-filter-edit="crit-ref" data-path="${esc(path)}" data-purpose="near" aria-label="Near location field">${keys.map((k) => {
      const kd = info.defs.get(k);
      const label = kd?.label ? `${U.lowerFirst(kd.label)} (${k})` : k;
      return `<option value="${esc(k)}" ${k === curRef ? "selected" : ""}>${esc(label)}</option>`;
    }).join("") || `<option value="">no fields on this profile</option>`}</select>`;
  } else {
    const lat = E.isPlainObject(near) && typeof near.lat === "number" ? near.lat : "";
    const lng = E.isPlainObject(near) && typeof near.lng === "number" ? near.lng : "";
    nearControl = `<input class="input near-coord" type="number" step="any" min="-90" max="90" data-filter-edit="crit-near-lat" data-path="${esc(path)}" value="${esc(lat)}" placeholder="Latitude" aria-label="Latitude">
      <input class="input near-coord" type="number" step="any" min="-180" max="180" data-filter-edit="crit-near-lng" data-path="${esc(path)}" value="${esc(lng)}" placeholder="Longitude" aria-label="Longitude">`;
  }
  const km = typeof val.km === "number" ? val.km : "";
  return `<div class="lf-value">
    <div class="value-head"><span class="field-label">Value</span><span class="hint-inline">Great-circle distance from a location</span></div>
    <div class="distance-row">
      <span class="inline-label">Near</span>
      ${modeSelect}
      ${nearControl}
      <label class="inline-number"><span>Within</span><input class="input" type="number" step="any" min="0.001" data-filter-edit="crit-km" data-path="${esc(path)}" value="${esc(km)}" aria-label="Kilometres"><span>km</span></label>
    </div>
    ${nearIsRef ? `<p class="hint small">Reads <code>${esc(near.$ref)}</code> from this profile at evaluation time.</p>` : ""}
  </div>`;
}

function critValueEditorHTML(node, path, def, info) {
  const op = node.op;
  const meta = E.OPERATORS[op];
  if (!meta) {
    return `<div class="lf-value"><span class="field-label">Value</span><p class="row-error">Unknown operator. Pick an operator to restore the value editor.</p></div>`;
  }
  if (op === "exists") {
    return `<div class="lf-value"><span class="field-label">Value</span><p class="hint small">No value needed. Passes when the target field has at least one value.</p></div>`;
  }
  if (op === "count-gte" || op === "count-lte") {
    return `<div class="lf-value"><span class="field-label">Value</span>
      <div class="value-row">${filterScalarControlHTML({ edit: "crit-count", path, type: "number", value: node.value, def: { type: "number", constraints: { integer: true, min: 0 } }, ariaLabel: "Count" })}</div>
      <p class="hint small">${op === "count-gte" ? "Target has at least this many values." : "Target has at most this many values."}</p>
    </div>`;
  }
  if (op === "count-between") {
    const arr = Array.isArray(node.value) ? node.value : [];
    return `<div class="lf-value"><span class="field-label">Value</span>
      <div class="range-row">
        ${filterScalarControlHTML({ edit: "crit-count-range", path, bound: 0, type: "number", value: arr[0], def: { type: "number", constraints: { integer: true, min: 0 } }, ariaLabel: "Minimum count" })}
        <span class="range-sep">to</span>
        ${filterScalarControlHTML({ edit: "crit-count-range", path, bound: 1, type: "number", value: arr[1], def: { type: "number", constraints: { integer: true, min: 0 } }, ariaLabel: "Maximum count" })}
      </div>
      <p class="hint small">Target value count is within this inclusive range.</p>
    </div>`;
  }
  if (op === "within-km") return critWithinKmHTML(node, path, def, info);
  if (op === "between") {
    const arr = Array.isArray(node.value) ? node.value : [];
    const t = def?.type ?? "number";
    return `<div class="lf-value"><span class="field-label">Value</span>
      <div class="range-row">
        ${filterScalarControlHTML({ edit: "crit-range", path, bound: 0, type: t, value: arr[0], def, ariaLabel: "Minimum" })}
        <span class="range-sep">to</span>
        ${filterScalarControlHTML({ edit: "crit-range", path, bound: 1, type: t, value: arr[1], def, ariaLabel: "Maximum" })}
      </div>
      <p class="hint small">Inclusive bounds.</p>
    </div>`;
  }
  const canRef = ["eq", "in", "gt", "gte", "lt", "lte", "contains", "starts-with", "ends-with", "matches"].includes(op);
  if (!canRef) {
    return `<div class="lf-value"><span class="field-label">Value</span><p class="row-error">Unsupported operator for the value editor. Edit this criterion in Advanced JSON.</p></div>`;
  }
  const isRef = F.isRefValue(node.value);
  const sourceSel = `<select class="input value-source" data-filter-edit="crit-source" data-path="${esc(path)}" aria-label="Value source">
    <option value="literal" ${isRef ? "" : "selected"}>literal value</option>
    <option value="ref" ${isRef ? "selected" : ""} ${info.selfKeys.length === 0 ? "disabled" : ""}>my profile field</option>
  </select>`;
  let inner;
  if (isRef) {
    inner = critRefSelectHTML(node.value, path, "value", info);
  } else if (op === "in") {
    inner = critInEditorHTML(node, path, def, info);
  } else if (["contains", "starts-with", "ends-with", "matches"].includes(op)) {
    inner = `<div class="value-row">${filterScalarControlHTML({ edit: "crit-value", path, type: "text", value: node.value, ariaLabel: "Value" })}</div>
      ${op === "matches" ? `<p class="hint small">Regular expression, case-sensitive unless (?i).</p>` : ""}`;
  } else if (op === "eq") {
    inner = `<div class="value-row">${filterScalarControlHTML({ edit: "crit-value", selectEdit: "crit-select-value", path, type: def?.type ?? "text", value: node.value, def, ariaLabel: "Value" })}</div>`;
  } else {
    inner = `<div class="value-row">${filterScalarControlHTML({ edit: "crit-value", selectEdit: "crit-select-value", path, type: def?.type ?? "number", value: node.value, def, ariaLabel: "Value" })}</div>`;
  }
  return `<div class="lf-value"><div class="value-head"><span class="field-label">Value</span>${sourceSel}</div>${inner}</div>`;
}

function critLeafEditorHTML(node, path, def, info, topLevel) {
  const meta = E.OPERATORS[node.op];
  const allowed = F.operatorsForDef(def);
  const ops = [...allowed];
  if (typeof node.op === "string" && node.op && !ops.includes(node.op)) ops.unshift(node.op);
  const opOptions = ops.map((op) => {
    const om = E.OPERATORS[op];
    let suffix = "";
    if (!om) suffix = " (unknown)";
    else if (!allowed.includes(op)) suffix = " (not allowed for this target type)";
    return `<option value="${esc(op)}" ${op === node.op ? "selected" : ""}>${esc(U.lowerFirst(F.operatorLabel(op)))}${suffix}</option>`;
  }).join("");
  const showQuant = !!meta?.quantifier && (def?.cardinality === "many" || node.quantifier !== undefined);
  const level = topLevel ? (node.level === "preferred" ? "preferred" : "required") : info.level;
  const defaultMissing = level === "preferred" ? "ignore" : "fail";
  let targetHint;
  if (!node.target) targetHint = "Field key on the other profile.";
  else if (def) targetHint = `${def.label ? `${def.label}, ` : ""}${typeLabel(def)}`;
  else targetHint = "No definition in this profile's standards or fields.";
  const quantOptions = node.quantifier !== undefined && !["any", "all", "none"].includes(node.quantifier)
    ? `<option value="${esc(node.quantifier)}" selected>${esc(node.quantifier)} (invalid)</option>`
    : "";
  const missingExtra = node.onMissing !== undefined && !["fail", "pass", "ignore"].includes(node.onMissing)
    ? `<option value="${esc(node.onMissing)}" selected>${esc(node.onMissing)} (invalid)</option>`
    : "";
  return `<div class="crit-leaf">
    <div class="crit-leaf-top">
      <div class="lf-field lf-target">
        <label class="field-label">Target field</label>
        <input class="input" list="filter-targets" data-filter-edit="crit-target" data-path="${esc(path)}" value="${esc(node.target ?? "")}" placeholder="field key" autocomplete="off" spellcheck="false" aria-label="Target field">
        <p class="hint small">${esc(targetHint)}</p>
      </div>
      <div class="lf-field lf-op">
        <label class="field-label">Operator</label>
        <select class="input" data-filter-edit="crit-op" data-path="${esc(path)}" aria-label="Operator">${node.op ? "" : `<option value="" selected>choose operator</option>`}${opOptions}</select>
        <p class="hint small">${esc(meta?.help ?? "Unknown operator")}</p>
      </div>
      ${showQuant ? `<div class="lf-field lf-quant">
        <label class="field-label">Quantifier</label>
        <select class="input" data-filter-edit="crit-quantifier" data-path="${esc(path)}" aria-label="Quantifier">
          <option value="" ${node.quantifier === undefined || node.quantifier === "any" ? "selected" : ""}>any (default)</option>
          <option value="all" ${node.quantifier === "all" ? "selected" : ""}>all</option>
          <option value="none" ${node.quantifier === "none" ? "selected" : ""}>none</option>
          ${quantOptions}
        </select>
        <p class="hint small">${def?.cardinality === "many" ? "Applies across the target's multiple values." : "Only valid on many-valued targets."}</p>
      </div>` : ""}
    </div>
    ${critValueEditorHTML(node, path, def, info)}
    <div class="lf-field lf-missing">
      <label class="field-label">When missing</label>
      <select class="input" data-filter-edit="crit-onmissing" data-path="${esc(path)}" aria-label="When missing">
        <option value="" ${node.onMissing === undefined ? "selected" : ""}>default (${defaultMissing})</option>
        <option value="fail" ${node.onMissing === "fail" ? "selected" : ""}>fail</option>
        <option value="pass" ${node.onMissing === "pass" ? "selected" : ""}>pass</option>
        <option value="ignore" ${node.onMissing === "ignore" ? "selected" : ""}>ignore</option>
        ${missingExtra}
      </select>
    </div>
  </div>`;
}

function critKindSelectHTML(node, path, depth) {
  const kind = F.nodeKind(node);
  const current = ["leaf", "all", "any", "not"].includes(kind) ? kind : "leaf";
  const canNest = depth < E.MAX_TREE_DEPTH;
  const options = [
    ["leaf", "field condition"],
    ["all", "all of (AND)"],
    ["any", "any of (OR)"],
    ["not", "not (negate)"],
  ];
  const opts = options.map(([value, label]) => {
    const disabled = value !== "leaf" && !canNest && value !== current;
    return `<option value="${value}" ${value === current ? "selected" : ""} ${disabled ? "disabled" : ""}>${label}</option>`;
  }).join("");
  return `<div class="lf-field crit-node-kind">
    <label class="field-label">${depth === 0 ? "Criterion type" : "Condition type"}</label>
    <select class="input" data-filter-edit="node-kind" data-path="${esc(path)}" aria-label="${depth === 0 ? "Criterion type" : "Condition type"}">${opts}</select>
  </div>`;
}

function critNodeEditorHTML(node, path, depth, info, opts = {}) {
  const { topLevel = false, removable = false } = opts;
  if (!E.isPlainObject(node)) {
    const text = JSON.stringify(node);
    return `<div class="crit-node crit-invalid-node">
      <div class="crit-invalid-row">
        <span class="row-error">Invalid condition value: <code>${esc(text)}</code></span>
        ${removable ? `<button type="button" class="icon-btn sm danger-text" data-action="remove-criterion" data-path="${esc(path)}" title="Remove condition" aria-label="Remove condition">${icon("trash", 14)}</button>` : ""}
      </div>
    </div>`;
  }
  const kind = F.nodeKind(node);
  const head = `<div class="crit-node-head">
    ${critKindSelectHTML(node, path, depth)}
    ${removable ? `<button type="button" class="icon-btn sm danger-text crit-remove-node" data-action="remove-criterion" data-path="${esc(path)}" title="Remove condition" aria-label="Remove condition">${icon("trash", 14)}</button>` : ""}
  </div>`;
  const wrapClass = topLevel ? "crit-node crit-node-top" : "crit-node crit-node-nested";
  if (kind === "all" || kind === "any") {
    const arrRaw = node[kind];
    const arr = Array.isArray(arrRaw) ? arrRaw : [];
    const invalid = !Array.isArray(arrRaw)
      ? `<p class="row-error">${kind} must be an array of conditions.</p>`
      : arr.length === 0
        ? `<p class="row-error">${kind} needs at least one condition.</p>`
        : "";
    const children = arr.map((child, i) => `<div class="comb-child">${critNodeEditorHTML(child, `${path}.${kind}.${i}`, depth + 1, info, { topLevel: false, removable: true })}</div>`).join("");
    const addDisabled = depth >= E.MAX_TREE_DEPTH ? "disabled" : "";
    return `<div class="${wrapClass}">
      ${head}
      <div class="crit-comb">
        <p class="comb-note">${kind === "all" ? "Every child condition must pass." : "At least one child condition must pass."}</p>
        ${invalid}
        ${children ? `<div class="comb-children">${children}</div>` : ""}
        <div><button type="button" class="btn sm" data-action="add-crit-child" data-path="${esc(path)}" ${addDisabled}>${icon("plus", 13)} Add condition</button></div>
      </div>
    </div>`;
  }
  if (kind === "not") {
    const hasChild = E.isPlainObject(node.not);
    const addDisabled = depth >= E.MAX_TREE_DEPTH ? "disabled" : "";
    const childHTML = hasChild
      ? critNodeEditorHTML(node.not, `${path}.not`, depth + 1, info, { topLevel: false, removable: false })
      : `<p class="row-error">not needs one condition.</p><div><button type="button" class="btn sm" data-action="add-crit-child" data-path="${esc(path)}" ${addDisabled}>${icon("plus", 13)} Add condition</button></div>`;
    return `<div class="${wrapClass}">
      ${head}
      <div class="crit-comb">
        <p class="comb-note">Passes when the condition below fails. Ignored stays ignored.</p>
        <div class="comb-children comb-children-single">${childHTML}</div>
      </div>
    </div>`;
  }
  return `<div class="${wrapClass}">
    ${head}
    ${critLeafEditorHTML(node, path, info.defs.get(node.target) ?? null, info, topLevel)}
  </div>`;
}

function criterionCardHTML(node, index, info, scopes) {
  const path = String(index);
  const valid = E.isPlainObject(node);
  const level = valid && node.level === "preferred" ? "preferred" : "required";
  const errors = scopes.criteria.get(path) ?? [];
  const idVal = valid && typeof node.id === "string" ? node.id : "";
  const weightVal = valid && node.weight !== undefined ? node.weight : 1;
  const groupVal = valid && typeof node.group === "string" ? node.group : "";
  const infoForNode = { ...info, level };
  const nodeHTML = valid
    ? critNodeEditorHTML(node, path, 0, infoForNode, { topLevel: true, removable: false })
    : `<p class="hint-inline">Saved value: <code>${esc(JSON.stringify(node))}</code></p>`;
  return `<div class="crit-card" data-crit-card="${index}">
    <div class="crit-card-head">
      <span class="crit-num" aria-hidden="true">${index + 1}</span>
      <div class="crit-id-wrap">
        <label class="field-label" for="crit-id-${index}">ID</label>
        ${valid
          ? `<input id="crit-id-${index}" class="input" data-filter-edit="criterion-id" data-path="${path}" value="${esc(idVal)}" placeholder="optional id" autocomplete="off" spellcheck="false">`
          : `<span class="hint-inline">Invalid criterion</span>`}
      </div>
      <div class="crit-level-wrap">
        <label class="field-label" for="crit-level-${index}">Level</label>
        <select id="crit-level-${index}" class="input" data-filter-edit="criterion-level" data-path="${path}" ${valid ? "" : "disabled"}>
          <option value="required" ${level === "required" ? "selected" : ""}>required</option>
          <option value="preferred" ${level === "preferred" ? "selected" : ""}>preferred</option>
        </select>
      </div>
      ${level === "preferred" ? `<div class="crit-weight-wrap">
        <label class="field-label" for="crit-weight-${index}">Weight</label>
        <input id="crit-weight-${index}" class="input" type="number" min="0" step="any" data-filter-edit="criterion-weight" data-path="${path}" value="${esc(filterInputValue(weightVal))}" placeholder="1">
      </div>
      <div class="crit-group-wrap">
        <label class="field-label" for="crit-group-${index}">Group</label>
        <input id="crit-group-${index}" class="input" list="filter-groups" data-filter-edit="crit-group" data-path="${path}" value="${esc(groupVal)}" placeholder="default" autocomplete="off" spellcheck="false">
      </div>` : ""}
      <div class="crit-tools">
        <button type="button" class="icon-btn sm" data-action="move-criterion" data-path="${path}" data-dir="up" title="Move up" aria-label="Move criterion ${index + 1} up" ${index === 0 ? "disabled" : ""}>${icon("arrowUp", 14)}</button>
        <button type="button" class="icon-btn sm" data-action="move-criterion" data-path="${path}" data-dir="down" title="Move down" aria-label="Move criterion ${index + 1} down" ${index === info.count - 1 ? "disabled" : ""}>${icon("arrowDown", 14)}</button>
        <button type="button" class="icon-btn sm" data-action="duplicate-criterion" data-path="${path}" title="Duplicate criterion" aria-label="Duplicate criterion ${index + 1}">${icon("copy", 14)}</button>
        <button type="button" class="icon-btn sm danger-text" data-action="remove-criterion" data-path="${path}" title="Remove criterion" aria-label="Remove criterion ${index + 1}">${icon("trash", 14)}</button>
      </div>
    </div>
    <div class="crit-node-wrap">${nodeHTML}</div>
    <div class="row-error" data-crit-error="${index}">${U.renderErrorList(errors)}</div>
  </div>`;
}

function thresholdsSectionHTML(filters, scopes) {
  const th = E.isPlainObject(filters.thresholds) ? filters.thresholds : {};
  const rows = [
    ["forward", "Forward", "Minimum score your filters must give a candidate for the forward direction to pass.", th.forward],
    ["backward", "Backward", "Minimum score a candidate's filters must give you for the backward direction to pass.", th.backward],
    ["mutual", "Mutual", "Minimum mean of both profiles' mutual-mode scores.", th.mutual],
  ];
  return `<section class="section">
    <div class="section-head">
      <h2>Thresholds</h2>
      <div class="actions">
        <span class="meta">Scores from 0 to 100. Blank uses 0.</span>
        <button type="button" class="btn sm danger-text" data-action="filters-clear">${icon("trash", 14)} Clear filters</button>
      </div>
    </div>
    <div class="threshold-grid">${rows.map(([key, label, hint, value]) => `<div class="form-field threshold-field">
      <label class="field-label" for="threshold-${key}">${label}</label>
      <input id="threshold-${key}" class="input" type="number" min="0" max="100" step="1" data-filter-edit="threshold" data-key="${key}" value="${esc(filterInputValue(value))}" placeholder="0">
      <p class="hint small">${esc(hint)}</p>
    </div>`).join("")}</div>
    <div class="row-error" data-filter-error="thresholds">${U.renderErrorList(scopes.thresholds)}</div>
  </section>`;
}

function groupsSectionHTML(filters, groups, scopes) {
  const rows = groups.map((g, i) => {
    const cfg = g.cfg ?? {};
    const isDefault = g.name === "default";
    const weight = cfg.weight !== undefined ? cfg.weight : 1;
    const threshold = cfg.threshold !== undefined ? cfg.threshold : 0;
    const usage = g.used > 0
      ? `Used by ${g.used} preferred ${g.used === 1 ? "criterion" : "criteria"}`
      : g.declared
        ? "No criteria use this group yet"
        : "";
    const errs = scopes.groups.get(g.name) ?? [];
    const canRemove = g.declared;
    return `<div class="group-row">
      <div class="group-name-field">
        <label class="field-label" for="group-name-${i}">Group</label>
        <input id="group-name-${i}" class="input" data-filter-edit="group-name" data-group="${esc(g.name)}" value="${esc(g.name)}" ${isDefault ? "disabled" : ""} autocomplete="off" spellcheck="false">
        ${usage ? `<div class="group-usage">${esc(usage)}</div>` : ""}
      </div>
      <div>
        <label class="field-label" for="group-weight-${i}">Weight</label>
        <input id="group-weight-${i}" class="input" type="number" min="0" step="any" data-filter-edit="group-weight" data-group="${esc(g.name)}" value="${esc(filterInputValue(weight))}" placeholder="1">
      </div>
      <div>
        <label class="field-label" for="group-threshold-${i}">Threshold</label>
        <input id="group-threshold-${i}" class="input" type="number" min="0" max="100" step="1" data-filter-edit="group-threshold" data-group="${esc(g.name)}" value="${esc(filterInputValue(threshold))}" placeholder="0">
      </div>
      <button type="button" class="icon-btn sm danger-text group-remove" data-action="remove-group" data-group="${esc(g.name)}" title="${canRemove ? "Remove group settings and use defaults" : "Using default settings"}" aria-label="Remove group ${esc(g.name)}" ${canRemove ? "" : "disabled"}>${icon("trash", 14)}</button>
      <div class="row-error" data-group-error="${esc(g.name)}">${U.renderErrorList(errs)}</div>
    </div>`;
  }).join("");
  return `<section class="section">
    <div class="section-head">
      <h2>Groups <span class="count">${groups.length}</span></h2>
      <div class="actions"><button type="button" class="btn sm" data-action="add-group">${icon("plus", 14)} Add group</button></div>
    </div>
    <p class="section-desc">Preferred criteria are scored per group. Weight scales how much a group contributes to the overall score; threshold is the minimum group score. Required criteria are not part of groups.</p>
    ${rows ? `<div class="group-list">${rows}</div>` : `<p class="empty-note">No groups yet. Groups appear when preferred criteria use them or when you add one here.</p>`}
    <div class="row-error" data-filter-error="groups">${U.renderErrorList(scopes.groupsGeneral)}</div>
  </section>`;
}

function criteriaSectionHTML(filters, info, scopes) {
  const criteria = Array.isArray(filters.criteria) ? filters.criteria : [];
  const cardInfo = { ...info, count: criteria.length };
  const cards = criteria.map((node, i) => criterionCardHTML(node, i, cardInfo, scopes)).join("");
  return `<section class="section">
    <div class="section-head">
      <h2>Criteria <span class="count">${criteria.length}</span></h2>
      <div class="actions">
        <button type="button" class="btn sm" data-action="add-criterion" data-level="required">${icon("plus", 14)} Add required</button>
        <button type="button" class="btn sm" data-action="add-criterion" data-level="preferred">${icon("plus", 14)} Add preferred</button>
      </div>
    </div>
    <p class="section-desc">Required criteria are hard gates: a failing required criterion rejects the candidate. Preferred criteria are weighted within their groups and produce the score. Each leaf targets a field on the other profile; values may reference fields on this profile as self.field.</p>
    ${cards ? `<div class="crit-list">${cards}</div>` : `<p class="empty-note">No criteria yet. This profile accepts every candidate with score 100.</p>`}
    <div class="row-error" data-filter-error="criteria">${U.renderErrorList(scopes.criteriaGeneral)}</div>
  </section>`;
}

function filterDatalistsHTML(profile, defs, filters, groups) {
  const referenced = collectCriteriaTargets(filters);
  const keys = [...new Set([...defs.keys(), ...referenced])];
  const targetOpts = keys.map((key) => {
    const def = defs.get(key);
    if (!def) return `<option value="${esc(key)}">no definition</option>`;
    const label = `${def.label ? `${U.lowerFirst(def.label)}, ` : ""}${typeLabel(def)}`;
    return `<option value="${esc(key)}">${esc(label)}</option>`;
  }).join("");
  const groupOpts = groups.map((g) => `<option value="${esc(g.name)}"></option>`).join("");
  return `<datalist id="filter-targets">${targetOpts}</datalist>
    <datalist id="filter-groups">${groupOpts}</datalist>`;
}

function filterAdvancedHTML(profile, ui) {
  const text = JSON.stringify(profile.filters === undefined ? {} : profile.filters, null, 2);
  const open = ui?.filtersRawOpen ? " open" : "";
  return `<section class="section filters-advanced">
    <div class="section-head"><h2>JSON</h2><span class="meta">Raw filters object and syntax reference</span></div>
    <details class="cheat" id="filters-raw"${open}>
      <summary>Edit filters JSON</summary>
      <div class="cheat-body">
        <p>Structured edits above save automatically. Applying JSON validates the whole filters block; invalid JSON or filter validation errors leave the profile unchanged.</p>
        <div class="form-field">
          <label class="field-label" for="filters-json">Filters JSON</label>
          <textarea id="filters-json" class="input json-input" rows="16" spellcheck="false">${esc(text)}</textarea>
        </div>
        <div id="filters-error" class="row-error"></div>
        <div class="form-actions">
          <button type="button" class="btn primary" data-action="filters-apply">${icon("check", 14)} Apply JSON</button>
          <button type="button" class="btn" data-action="filters-format">Format</button>
        </div>
      </div>
    </details>
    ${filtersCheatSheet()}
  </section>`;
}

function editFiltersTabHTML(ctx, profile) {
  const { store, ui } = ctx;
  const admin = isAdmin(ctx);
  const raw = profile.filters === undefined ? {} : profile.filters;
  const scopes = F.filterErrorScopes(raw);
  const banner = `<div id="validation-banner">${validationBannerHTML(profileErrors(ctx, profile))}</div>`;
  const advanced = admin ? filterAdvancedHTML(profile, ui) : "";
  if (!E.isPlainObject(raw)) {
    return `${banner}
      <div class="row-error" data-filter-error="general">${U.renderErrorList(scopes.general)}</div>
      <section class="section">
        <div class="section-head">
          <h2>Filters</h2>
          <div class="actions"><button type="button" class="btn sm danger-text" data-action="filters-clear">${icon("trash", 14)} Clear filters</button></div>
        </div>
        <p class="row-error">filters must be an object.${admin ? " Fix the value in the JSON editor below, or clear filters and start over." : " Clear filters and start over."}</p>
      </section>
      ${advanced}`;
  }
  const defs = E.buildDefs(profile, store.standardsMap);
  const info = { defs, selfKeys: Object.keys(profile.fields ?? {}) };
  const groups = F.collectGroups(raw);
  return `${banner}
    <div class="row-error" data-filter-error="general">${U.renderErrorList(scopes.general)}</div>
    ${filterDatalistsHTML(profile, defs, raw, groups)}
    ${thresholdsSectionHTML(raw, scopes)}
    ${groupsSectionHTML(raw, groups, scopes)}
    ${criteriaSectionHTML(raw, info, scopes)}
    ${advanced}`;
}

function editRawTabHTML(ctx, profile) {
  return `<div id="validation-banner">${validationBannerHTML(profileErrors(ctx, profile))}</div>
    <section class="section">
      <div class="section-head"><h2>Profile JSON</h2><span class="meta">Whole profile document</span></div>
      <p class="hint">Apply JSON accepts any valid JSON object with a string id and object fields, even when validation fails, so you can test invalid profiles.</p>
      <div class="form-field">
        <label class="field-label" for="raw-json">Profile JSON</label>
        <textarea id="raw-json" class="input json-input large" spellcheck="false" rows="30">${esc(JSON.stringify(profile, null, 2))}</textarea>
      </div>
      <div id="raw-error" class="row-error"></div>
      <div class="form-actions">
        <button type="button" class="btn primary" data-action="raw-apply">${icon("check", 14)} Apply JSON</button>
        <button type="button" class="btn" data-action="raw-format">Format</button>
        <button type="button" class="btn" data-action="raw-copy">${icon("copy", 14)} Copy</button>
      </div>
    </section>`;
}

export function editView(ctx) {
  const { store, ui, route } = ctx;
  const profile = store.getProfile(route.id);
  if (!profile) return notFoundView(ctx);
  if (!canEditProfile(ctx, profile.id)) {
    return `<section class="view"><div class="section">
      <h1>Editing is not available for this profile</h1>
      <p class="page-sub">In User mode you can only edit the profile you are acting as. Pick it in the sidebar under Acting as, or switch to Admin mode.</p>
      <div class="actions"><a class="btn" href="#/profile/${encodeURIComponent(profile.id)}">${icon("arrowLeft", 14)} Back to ${esc(U.displayName(profile))}</a></div>
    </div></section>`;
  }
  const errors = profileErrors(ctx, profile);
  const pEnc = encodeURIComponent(profile.id);
  const admin = isAdmin(ctx);
  const allowedTabs = admin ? ["fields", "filters", "profile", "raw"] : ["fields", "filters", "profile"];
  const tab = allowedTabs.includes(ui.editTab) ? ui.editTab : "fields";
  let body;
  if (tab === "filters") body = editFiltersTabHTML(ctx, profile);
  else if (tab === "profile") body = editProfileTabHTML(ctx, profile, errors);
  else if (tab === "raw" && admin) body = editRawTabHTML(ctx, profile);
  else body = editFieldsTabHTML(ctx, profile, errors);
  const tabDefs = admin
    ? [["fields", "Fields"], ["filters", "Filters"], ["profile", "Profile"], ["raw", "Raw JSON"]]
    : [["fields", "Fields"], ["filters", "Filters"], ["profile", "Profile"]];
  const tabs = tabDefs
    .map(([key, label]) => `<button class="tab${tab === key ? " active" : ""}" data-action="edit-tab" data-tab="${key}" role="tab" aria-selected="${tab === key}">${label}</button>`)
    .join("");
  return `<section class="view">
    <a class="back-link" href="#/profile/${pEnc}">${icon("arrowLeft", 14)} Back to ${esc(U.displayName(profile))}</a>
    <div class="page-head">
      <div>
        <h1>Edit ${esc(U.displayName(profile))}</h1>
        <div class="meta-row"><code class="pid">${esc(profile.id)}</code><span id="edit-validity-badge">${U.validityBadge(errors)}</span></div>
      </div>
      <div class="actions">
        <a class="btn" href="#/profile/${pEnc}">${icon("eye", 15)} View profile</a>
      </div>
    </div>
    <div class="tabs" role="tablist">${tabs}</div>
    <div class="edit-body">${body}</div>
  </section>`;
}

// ---------------------------------------------------------------------------
// New profile
// ---------------------------------------------------------------------------

export function newProfileView(ctx) {
  const { store, ui } = ctx;
  const admin = isAdmin(ctx);
  const title = admin ? "New profile" : "Create account";
  const stdChecks = store.standards.map((std, i) => {
    const ref = `${std.id}@${std.version}`;
    const checked = std.id === "core" || i === 0;
    return `<label class="check-chip${checked ? " checked" : ""}"><input type="checkbox" name="new-standard" value="${esc(ref)}" ${checked ? "checked" : ""}><span><strong>${esc(ref)}</strong><span class="muted small">${esc(std.title ?? "")}</span></span></label>`;
  }).join("");
  const cloneOptions = sortedProfiles(store).map((p) => `<option value="${esc(p.id)}">${esc(U.lowerFirst(U.displayName(p)))} (${esc(p.id)})</option>`).join("");
  return `<section class="view">
    <a class="back-link" href="${admin ? "#/profiles" : "#/search"}">${icon("arrowLeft", 14)} ${admin ? "Profiles" : "Search"}</a>
    <div class="page-head"><h1>${title}</h1></div>
    <section class="section form-section">
      <form id="new-profile-form" autocomplete="off">
        ${admin ? `<div class="form-field">
          <label class="field-label" for="new-clone">Start from</label>
          <select id="new-clone" class="input"><option value="">blank profile</option>${cloneOptions}</select>
          <p class="hint">Clone copies all fields, access descriptors and filters with a new id.</p>
        </div>` : ""}
        <div class="form-field">
          <label class="field-label" for="new-id">Profile ID</label>
          <input id="new-id" class="input" value="${esc(ui.newId ?? "")}" required>
          <p class="hint">Must be unique in the workspace.</p>
        </div>
        <div id="new-blank-only">
          <div class="form-grid-2">
            <div class="form-field">
              <label class="field-label" for="new-name">Display name</label>
              <input id="new-name" class="input" placeholder="Dana">
            </div>
            <div class="form-field">
              <label class="field-label" for="new-age">Age</label>
              <input id="new-age" class="input" type="number" min="13" max="125" step="1">
            </div>
          </div>
          <div class="form-field">
            <span class="field-label">Standards</span>
            <div class="check-list">${stdChecks}</div>
            <p class="hint">core@1 requires display_name and age for a valid profile. You can fill them here or in the editor.</p>
          </div>
        </div>
        <div class="form-actions">
          <button type="submit" class="btn primary">${icon("plus", 15)} ${admin ? "Create profile" : "Create account"}</button>
          <a class="btn" href="${admin ? "#/profiles" : "#/search"}">Cancel</a>
        </div>
      </form>
    </section>
  </section>`;
}

// ---------------------------------------------------------------------------
// Standards
// ---------------------------------------------------------------------------

function constraintsCell(def) {
  const bits = [];
  if (Array.isArray(def.options)) bits.push(def.options.map((o) => `<span class="tag">${esc(o)}</span>`).join(" "));
  const c = def.constraints ?? {};
  for (const [k, v] of Object.entries(c)) bits.push(`<code class="constraint">${esc(k)}: ${esc(JSON.stringify(v))}</code>`);
  return bits.length ? `<div class="constraint-list">${bits.join(" ")}</div>` : `<span class="muted">None</span>`;
}

export function standardsView(ctx) {
  const { store } = ctx;
  const cards = store.standards.map((std) => {
    const errors = E.validateStandard(std);
    const fields = Object.entries(std.fields ?? {});
    const rows = fields.map(([key, def]) => {
      const d = def.defaultAccess !== undefined ? U.describeAccessDescriptor(def.defaultAccess) : null;
      return `<tr>
        <td><code>${esc(key)}</code>${def.label ? `<div class="muted small">${esc(def.label)}</div>` : ""}${def.description ? `<div class="muted small">${esc(def.description)}</div>` : ""}</td>
        <td><span class="tag mono">${esc(typeLabel(def))}</span></td>
        <td>${def.required ? `<span class="tag warn">Required</span>` : `<span class="muted">Optional</span>`}</td>
        <td>${constraintsCell(def)}</td>
        <td>${d ? `<span class="tag kind-${d.kind}" title="${esc(d.detail)}">${esc(d.label)}</span>` : `<span class="muted">Unset, resolves to no</span>`}</td>
      </tr>`;
    }).join("");
    return `<section class="section std-card">
      <div class="section-head"><h2><code>${esc(std.id)}@${esc(std.version)}</code> <span class="std-title">${esc(std.title ?? "")}</span></h2><span class="meta">${fields.length} fields</span></div>
      ${std.description ? `<p class="section-desc">${esc(std.description)}</p>` : ""}
      ${errors.length ? `<div class="banner danger"><div><strong>Standard validation errors</strong>${U.renderErrorList(errors)}</div></div>` : ""}
      <div class="table-wrap"><table class="data-table">
        <thead><tr><th>Field</th><th>Type</th><th>Required</th><th>Options and constraints</th><th>Default access</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
    </section>`;
  }).join("");
  return `<section class="view">
    <div class="page-head">
      <div>
        <h1>Standards <span class="count">${store.standards.length}</span></h1>
        <p class="page-sub">Read-only field definitions loaded from standards/*.json. Profiles reference them as id@version.</p>
      </div>
    </div>
    ${cards || `<div class="section"><div class="empty"><p>No standards found. Add JSON files to the standards directory and restart the server.</p></div></div>`}
  </section>`;
}

// ---------------------------------------------------------------------------
// Modals
// ---------------------------------------------------------------------------

const CONDITIONAL_TEMPLATE = `{
  "when": { "subject": "viewer", "target": "age", "op": "gte", "value": 20 },
  "then": "match-only",
  "else": "no"
}`;

function accessDraft(entry, def) {
  const { value: raw } = U.rawAccessOf(entry, def);
  const all = ["forward", "backward", "mutual"];
  if (raw === undefined) return { mode: "default", directions: all, revealOn: "mutual-accept", conditionalText: CONDITIONAL_TEMPLATE };
  if (typeof raw === "string") return { mode: raw, directions: all, revealOn: "mutual-accept", conditionalText: CONDITIONAL_TEMPLATE };
  if (raw && typeof raw === "object" && "when" in raw) return { mode: "conditional", directions: all, revealOn: "mutual-accept", conditionalText: JSON.stringify(raw, null, 2) };
  if (raw && typeof raw === "object") {
    return {
      mode: raw.mode ?? "no",
      directions: Array.isArray(raw.directions) ? all.filter((d) => raw.directions.includes(d)) : all,
      revealOn: raw.revealOn ?? "mutual-accept",
      conditionalText: CONDITIONAL_TEMPLATE,
    };
  }
  return { mode: "default", directions: all, revealOn: "mutual-accept", conditionalText: CONDITIONAL_TEMPLATE };
}

function accessModalHTML(ctx) {
  const { store, route, ui } = ctx;
  const profile = store.getProfile(route.id);
  if (!profile) return "";
  const key = ui.modal.key;
  const entry = profile.fields?.[key];
  const def = E.buildDefs(profile, store.standardsMap).get(key) ?? null;
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return "";
  const draft = accessDraft(entry, def);
  const defaultDesc = def?.source === "standard" && def.defaultAccess !== undefined ? U.describeAccessDescriptor(def.defaultAccess) : null;
  const defaultText = defaultDesc
    ? `Standard defaultAccess resolves to <code>${esc(defaultDesc.label)}</code> (${esc(defaultDesc.detail)})`
    : `No default is set, so access resolves to <code>no</code> (owner only)`;
  const modes = [
    ["default", "Default", defaultDesc ? `Inherits standard default: ${defaultDesc.label}` : "Inherits default: no"],
    ["yes", "yes", "Public, searchable, filterable"],
    ["match-only", "match-only", "Hidden until unlocked, filterable"],
    ["matching-filters", "matching-filters", "Never displayed, filterable"],
    ["no", "no", "Owner only, never shared or tested"],
    ["conditional", "conditional", "When condition, then descriptor"],
  ];
  const modeRadios = modes.map(([val, label, hint]) => `<label class="mode-card${draft.mode === val ? " selected" : ""}">
      <input type="radio" name="access-mode" value="${val}" ${draft.mode === val ? "checked" : ""}>
      <span><strong>${esc(label)}</strong><small>${esc(hint)}</small></span>
    </label>`).join("");
  const dirChecks = ["forward", "backward", "mutual"].map((d) => `<label class="check-chip${draft.directions.includes(d) ? " checked" : ""}"><input type="checkbox" name="access-direction" value="${d}" ${draft.directions.includes(d) ? "checked" : ""}><span>${d}</span></label>`).join("");
  const dirHidden = draft.mode === "default" || draft.mode === "no" || draft.mode === "conditional";
  return `<dialog class="modal" id="modal-dialog">
    <div class="modal-body">
      <div class="modal-head"><h2>Access for <code>${esc(key)}</code></h2><button type="button" class="icon-btn" data-action="close-modal" aria-label="Close">${icon("x", 16)}</button></div>
      <p class="modal-sub">${esc(def?.label ?? "")}. <code>${esc(typeLabel(def))}</code>. ${def?.source === "standard" ? `Standard ${esc(def.standardRef)}.` : "Inline field."}</p>
      <div class="mode-grid">${modeRadios}</div>
      <div class="access-section" data-section="default"><p class="hint">Used when the profile omits access: ${defaultText}. Choose a mode to override it.</p></div>
      <div class="access-section" data-section="directions" ${dirHidden ? "hidden" : ""}>
        <div class="field-label">Testable in directions</div>
        <div class="check-list">${dirChecks}</div>
        <p class="hint">Filters may test this field as a target only in the listed evaluation modes. With all three checked, directions is omitted (all directions are allowed). With none checked, it is never filterable. Testability does not depend on whether the value is displayed.</p>
      </div>
      <div class="access-section" data-section="reveal" ${draft.mode === "match-only" ? "" : "hidden"}>
        <label class="field-label" for="access-reveal">revealOn unlock policy</label>
        <select id="access-reveal" class="input">
          <option value="mutual-accept" ${draft.revealOn === "mutual-accept" ? "selected" : ""}>mutual-accept (default): unlock when the relation is matched</option>
          <option value="mutual-match" ${draft.revealOn === "mutual-match" ? "selected" : ""}>mutual-match: unlock when the mutual evaluation passes</option>
        </select>
      </div>
      <div class="access-section" data-section="conditional" ${draft.mode === "conditional" ? "" : "hidden"}>
        <label class="field-label" for="access-conditional">Conditional descriptor JSON</label>
        <textarea id="access-conditional" class="input json-input" rows="11" spellcheck="false">${esc(draft.conditionalText)}</textarea>
        <p class="hint">Object with when (condition), then (descriptor) and optional else (default no). Conditions use subject viewer (default) or owner, and may use $ref viewer.field or owner.field. Validated on Apply.</p>
      </div>
      <div class="access-section" data-section="no" ${draft.mode === "no" ? "" : "hidden"}><p class="hint">Owner only. Never displayed to others, never searchable and never tested by other filters. Required fields still need a value.</p></div>
      <div id="access-error" class="row-error"></div>
      <div class="modal-actions">
        <button type="button" class="btn" data-action="close-modal">Cancel</button>
        <button type="button" class="btn primary" data-action="access-apply">${icon("check", 14)} Apply access</button>
      </div>
    </div>
  </dialog>`;
}

function standardFieldModalHTML(ctx) {
  const { store, route } = ctx;
  const profile = store.getProfile(route.id);
  if (!profile) return "";
  const options = availableStandardFields(profile, store);
  const optHTML = options.map(({ key, def, ref }) => `<option value="${esc(key)}">${esc(U.lowerFirst(def.label ?? key))} (${esc(ref)}, ${esc(typeLabel(def))}${def.required ? ", required" : ""})</option>`).join("");
  return `<dialog class="modal" id="modal-dialog">
    <div class="modal-body">
      <div class="modal-head"><h2>Add standard field</h2><button type="button" class="icon-btn" data-action="close-modal" aria-label="Close">${icon("x", 16)}</button></div>
      <p class="modal-sub">Pick an unused field defined by this profile's standards.</p>
      ${options.length ? `<div class="form-field">
        <label class="field-label" for="standard-field-pick">Field</label>
        <select id="standard-field-pick" class="input">${optHTML}</select>
      </div>` : `<p class="empty-note">No unused fields in the selected standards.</p>`}
      <div id="standard-field-error" class="row-error"></div>
      <div class="modal-actions">
        <button type="button" class="btn" data-action="close-modal">Cancel</button>
        <button type="button" class="btn primary" data-action="add-standard-field-apply" ${options.length === 0 ? "disabled" : ""}>${icon("plus", 14)} Add field</button>
      </div>
    </div>
  </dialog>`;
}

function customFieldModalHTML() {
  const typeOpts = E.CORE_TYPES.map((t) => `<option value="${t}">${t}</option>`).join("");
  return `<dialog class="modal" id="modal-dialog">
    <div class="modal-body">
      <div class="modal-head"><h2>New custom field</h2><button type="button" class="icon-btn" data-action="close-modal" aria-label="Close">${icon("x", 16)}</button></div>
      <p class="modal-sub">Declared inline on this profile. Inline fields cannot be required.</p>
      <div class="form-grid">
        <div class="form-field"><label class="field-label" for="cf-key">Field key</label><input id="cf-key" class="input" placeholder="love_language" autocomplete="off"></div>
        <div class="form-field"><label class="field-label" for="cf-type">Type</label><select id="cf-type" class="input">${typeOpts}</select></div>
        <div class="form-field"><label class="field-label" for="cf-label">Label</label><input id="cf-label" class="input" placeholder="Love language" autocomplete="off"></div>
        <div class="form-field"><label class="field-label" for="cf-cardinality">Cardinality</label><select id="cf-cardinality" class="input"><option value="one">one</option><option value="many">many</option></select></div>
      </div>
      <div class="form-field">
        <label class="field-label" for="cf-options">Options for choice fields</label>
        <input id="cf-options" class="input" placeholder="words, time, gifts, service, touch" autocomplete="off">
        <p class="hint">Comma separated. Only used when the type is choice.</p>
      </div>
      <div class="form-field">
        <label class="field-label" for="cf-constraints">Constraints JSON</label>
        <textarea id="cf-constraints" class="input json-input" rows="4" spellcheck="false" placeholder='{ "maxLength": 60 }'></textarea>
        <p class="hint">Optional JSON object.</p>
      </div>
      <div id="cf-error" class="row-error"></div>
      <div class="modal-actions">
        <button type="button" class="btn" data-action="close-modal">Cancel</button>
        <button type="button" class="btn primary" data-action="custom-field-apply">${icon("plus", 14)} Add field</button>
      </div>
    </div>
  </dialog>`;
}

export function modalHTML(ctx) {
  if (!ctx.ui.modal) return "";
  if (ctx.ui.modal.type === "access") return accessModalHTML(ctx);
  if (ctx.ui.modal.type === "standard-field") return standardFieldModalHTML(ctx);
  if (ctx.ui.modal.type === "custom-field") return customFieldModalHTML();
  return "";
}

export function saveIndicatorHTML(state) {
  if (state === "saving") return `<span class="save-text saving">Saving...</span>`;
  if (state === "error") return `<span class="save-text error">Save failed</span>`;
  return `<span class="save-text">Saved</span>`;
}
