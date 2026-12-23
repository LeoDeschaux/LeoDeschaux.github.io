import * as E from "../engine.js";
import * as F from "../filters.js";
import * as U from "../ui.js";
import { esc, icon } from "../ui.js";
import { getPersona, profileErrors, standardTags, notFoundView } from "../views.js";


function visibleFieldsTableHTML(pd) {
  if (pd.visible.length === 0) return `<p class="empty-note">No fields are visible to this viewer.</p>`;
  const rows = pd.visible.map((f) => {
    const def = f.def;
    return `<tr>
      <td><div class="field-name">${esc(def?.label ?? f.key)}</div></td>
      <td>${U.renderValuesHTML(def, f.values)}</td>
    </tr>`;
  }).join("");
  return `<div class="table-wrap"><table class="data-table fields-table">
    <thead><tr><th>Field</th><th>Value</th></tr></thead>
    <tbody>${rows}</tbody>
  </table></div>`;
}

function hiddenFieldsTableHTML(hidden, viewerLabel) {
  if (hidden.length === 0) return "";
  const rows = hidden.map((f) => {
    const traceTitle = f.trace?.length ? JSON.stringify(f.trace.map((t) => ({ condition: t.condition, result: t.result })), null, 2) : "";
    return `<tr>
      <td><div class="field-name">${esc(f.def?.label ?? f.key)}</div></td>
      <td>${esc(f.reason.text)}${f.trace?.length ? ` <span class="meta" title="${esc(traceTitle)}">(conditional)</span>` : ""}</td>
    </tr>`;
  }).join("");
  return `<div class="hidden-block">
    <h3 class="hidden-title">Hidden from ${viewerLabel} <span class="count">${hidden.length}</span></h3>
    <div class="table-wrap"><table class="data-table hidden-table">
      <thead><tr><th>Field</th><th>Reason</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
  </div>`;
}

function describeNode(node) {
  if (!node || typeof node !== "object") return "";
  if (Array.isArray(node.any)) return `any of ${node.any.length} condition${node.any.length > 1 ? "s" : ""}`;
  if (Array.isArray(node.all)) return `all of ${node.all.length} condition${node.all.length > 1 ? "s" : ""}`;
  if (node.not && typeof node.not === "object") return `not (${describeNode(node.not)})`;
  const v = node.value === undefined ? "" : " " + JSON.stringify(node.value);
  const q = node.quantifier && node.quantifier !== "any" ? ` [${node.quantifier}]` : "";
  return `${node.target} ${F.operatorLabel(node.op).toLowerCase()}${v}${q}`;
}

function criterionChildrenListHTML(children) {
  if (!Array.isArray(children)) return "";
  return `<ul class="child-list">${children.map((c) => `<li>${U.statusChip(c.status)} <code>${esc(c.reason)}</code>${c.children ? criterionChildrenListHTML(c.children) : ""}</li>`).join("")}</ul>`;
}

function criteriaTableHTML(criteria) {
  const rows = criteria.map((c) => {
    const level = c.level === "preferred" ? `Preferred, weight ${c.weight}, group ${esc(c.group)}` : "Required";
    return `<tr>
      <td>${U.statusChip(c.status)}</td>
      <td><code>${esc(c.id)}</code></td>
      <td>${level}</td>
      <td><code class="expr">${esc(describeNode(c.node))}</code></td>
      <td class="muted">${esc(c.reason)}${c.missing ? " (missing)" : ""}${c.children ? criterionChildrenListHTML(c.children) : ""}</td>
    </tr>`;
  }).join("");
  return `<div class="table-wrap"><table class="data-table crit-table">
    <thead><tr><th>Status</th><th>Criterion</th><th>Level</th><th>Condition</th><th>Result</th></tr></thead>
    <tbody>${rows}</tbody>
  </table></div>`;
}

function groupsTableHTML(groups) {
  const list = Object.values(groups ?? {});
  if (list.length === 0) return "";
  const rows = list.map((g) => `<tr>
    <td>${esc(g.name)}${g.met ? "" : ` <span class="tag danger">Below threshold</span>`}</td>
    <td class="num">${E.formatScore(g.score)}</td>
    <td class="num">${E.formatScore(g.threshold)}</td>
    <td class="num">${g.weight}</td>
    <td>${g.passed} of ${g.applicable}${g.ignored ? `, ${g.ignored} ignored` : ""}</td>
  </tr>`).join("");
  return `<h3 class="subhead">Scoring groups</h3>
    <div class="table-wrap"><table class="data-table compact group-table">
      <thead><tr><th>Group</th><th class="num">Score</th><th class="num">Threshold</th><th class="num">Weight</th><th>Passed</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>`;
}

function runDetailHTML(run, title, subtitle = "") {
  return `<div class="run-detail">
    <div class="run-head">
      <div>
        <div class="run-title">${esc(title)}</div>
        ${subtitle ? `<div class="meta">${esc(subtitle)}</div>` : ""}
      </div>
      <div class="run-score"><span class="meta">Score</span> <strong>${E.formatScore(run.score)}</strong><span class="meta"> / 100</span></div>
    </div>
    ${run.criteria.length ? criteriaTableHTML(run.criteria) : `<p class="empty-note">No criteria. This filter set accepts everyone with score 100.</p>`}
    ${groupsTableHTML(run.groups)}
  </div>`;
}

function verdictCellHTML(title, sub, pass, score, notes) {
  return `<div class="verdict-cell">
    <div class="verdict-head">
      <span class="verdict-title">${esc(title)}</span>
      <span class="tag ${pass ? "ok" : "danger"}">${pass ? "Pass" : "Fail"}</span>
    </div>
    <div class="verdict-sub">${esc(sub)}</div>
    <div class="verdict-score">${E.formatScore(score)}<span class="score-den"> / 100</span></div>
    <ul class="verdict-notes">${notes.map((n) => `<li class="${n.ok ? "ok" : "bad"}">${esc(n.text)}</li>`).join("")}</ul>
  </div>`;
}

function pairSectionHTML(ctx, persona, profile) {
  const { store, ui } = ctx;
  let pair;
  try {
    pair = E.evaluatePair(persona, profile, store.standardsMap);
  } catch (e) {
    return `<section class="section pair-section"><div class="banner danger"><div>Evaluation failed: ${esc(e.message)}</div></div></section>`;
  }
  const viewerName = U.displayName(persona);
  const ownerName = U.displayName(profile);
  const f = pair.forward, b = pair.backward, m = pair.mutual;
  const fNotes = [
    { ok: f.requiredOk, text: f.requiredOk ? "Required criteria pass" : `Required failed: ${f.requiredFailed.join(", ")}` },
    ...(f.groupsBelow.length ? [{ ok: false, text: `Group threshold failed: ${f.groupsBelow.join(", ")}` }] : []),
    { ok: f.thresholdMet, text: `Score ${E.formatScore(f.score)} against forward threshold ${E.formatScore(f.threshold)}` },
  ];
  const bNotes = [
    { ok: b.requiredOk, text: b.requiredOk ? "Required criteria pass" : `Required failed: ${b.requiredFailed.join(", ")}` },
    ...(b.groupsBelow.length ? [{ ok: false, text: `Group threshold failed: ${b.groupsBelow.join(", ")}` }] : []),
    { ok: b.thresholdMet, text: `Score ${E.formatScore(b.score)} against ${ownerName}'s forward threshold ${E.formatScore(b.threshold)}` },
    { ok: b.floorMet, text: `Score ${E.formatScore(b.score)} against ${viewerName}'s incoming floor ${E.formatScore(b.incomingFloor)}` },
  ];
  const mNotes = [
    { ok: m.forwardMode.pass, text: `Forward half in mutual mode: ${E.formatScore(m.forwardMode.score)}` },
    { ok: m.backwardMode.pass, text: `Backward half in mutual mode: ${E.formatScore(m.backwardMode.score)}` },
    { ok: m.thresholdMet, text: `Mean ${E.formatScore(m.score)} against mutual threshold ${E.formatScore(m.threshold)}` },
  ];
  const dir = ["forward", "backward", "mutual"].includes(ui.pairDir) ? ui.pairDir : "forward";
  let detail = "";
  if (dir === "forward") {
    detail = runDetailHTML(f, `${viewerName}'s filters on ${ownerName}`, `Direction mode forward. ${viewerName} is A, ${ownerName} is B.`);
  } else if (dir === "backward") {
    detail = runDetailHTML(b, `${ownerName}'s filters on ${viewerName}`, `Direction mode backward. ${ownerName}'s filters run against ${viewerName}'s fields.`);
  } else {
    detail = `<p class="section-note">Mutual mode re-evaluates both directions with direction mode mutual. Only fields whose directions include mutual are testable. The mean of both scores must reach max(${viewerName} mutual ${E.formatScore(persona.filters?.thresholds?.mutual ?? 0)}, ${ownerName} mutual ${E.formatScore(profile.filters?.thresholds?.mutual ?? 0)}) = ${E.formatScore(m.threshold)}.</p>
      ${runDetailHTML(m.forwardMode, `Forward half: ${viewerName}'s filters on ${ownerName}`, "Direction mode mutual")}
      ${runDetailHTML(m.backwardMode, `Backward half: ${ownerName}'s filters on ${viewerName}`, "Direction mode mutual")}`;
  }
  const tabs = [
    ["forward", "Forward"],
    ["backward", "Backward"],
    ["mutual", "Mutual"],
  ].map(([key, label]) => `<button class="tab${dir === key ? " active" : ""}" data-action="pair-dir" data-dir="${key}" role="tab" aria-selected="${dir === key}">${label}</button>`).join("");
  return `<section class="section pair-section">
    <div class="section-head"><h2>Pair evaluation</h2><span class="meta">A is ${esc(viewerName)}, B is ${esc(ownerName)}</span></div>
    <div class="verdict-grid">
      ${verdictCellHTML("Forward", `${viewerName} to ${ownerName}: A's filters on B`, f.pass, f.score, fNotes)}
      ${verdictCellHTML("Backward", `${viewerName} from ${ownerName}: B's filters on A`, b.pass, b.score, bNotes)}
      ${verdictCellHTML("Mutual", "Both directions in mutual mode", m.pass, m.score, mNotes)}
    </div>
    <div class="tabs" role="tablist">${tabs}</div>
    <div class="pair-detail">${detail}</div>
  </section>`;
}

function ownFiltersHTML(profile, pEnc) {
  const raw = profile.filters;
  const editAction = `<a class="btn sm" href="#/profile/${pEnc}/edit" data-action="edit-filters" data-id="${esc(profile.id)}">${icon("edit", 14)} Edit filters</a>`;
  if (raw !== undefined && !E.isPlainObject(raw)) {
    return `<section class="section">
      <div class="section-head"><h2>Filters</h2><div class="actions">${editAction}</div></div>
      <p class="empty-note">Filters must be an object to display. Open the editor to fix or clear them.</p>
    </section>`;
  }
  const filters = E.isPlainObject(raw) ? raw : {};
  const th = E.isPlainObject(filters.thresholds) ? filters.thresholds : {};
  const criteria = Array.isArray(filters.criteria) ? filters.criteria : [];
  const groups = F.collectGroups(filters);
  const declaredGroups = E.isPlainObject(filters.groups) ? Object.keys(filters.groups) : [];
  const empty = criteria.length === 0 && Object.keys(th).length === 0 && declaredGroups.length === 0;
  if (empty) {
    return `<section class="section">
      <div class="section-head"><h2>Filters</h2><div class="actions">${editAction}</div></div>
      <p class="empty-note">No filters yet. This profile accepts everyone with score 100.</p>
    </section>`;
  }
  const thresholdRows = [
    ["Forward", th.forward],
    ["Backward", th.backward],
    ["Mutual", th.mutual],
  ].map(([label, value]) => `<tr>
    <td>${label}</td>
    <td class="num">${E.formatScore(typeof value === "number" ? value : 0)}</td>
  </tr>`).join("");
  const groupRows = groups.map((g) => {
    const cfg = g.cfg ?? {};
    const weight = cfg.weight !== undefined ? cfg.weight : 1;
    const threshold = cfg.threshold !== undefined ? cfg.threshold : 0;
    return `<tr>
      <td>${esc(g.name)}</td>
      <td class="num">${esc(weight)}</td>
      <td class="num">${esc(threshold)}</td>
      <td class="num">${g.used}</td>
    </tr>`;
  }).join("");
  const critRows = criteria.map((node, i) => {
    if (!E.isPlainObject(node)) {
      return `<tr><td><code>#${i + 1}</code></td><td></td><td><span class="tag danger">Invalid criterion</span></td></tr>`;
    }
    const id = typeof node.id === "string" && node.id.length > 0 ? node.id : `#${i + 1}`;
    const level = node.level === "preferred"
      ? `Preferred${typeof node.weight === "number" ? `, weight ${node.weight}` : ""}${typeof node.group === "string" && node.group ? `, group ${esc(node.group)}` : ""}`
      : "Required";
    return `<tr>
      <td><code>${esc(id)}</code></td>
      <td>${level}</td>
      <td><code class="expr">${esc(describeNode(node))}</code></td>
    </tr>`;
  }).join("");
  return `<section class="section">
    <div class="section-head"><h2>Filters</h2><div class="actions">${editAction}</div></div>
    <h3 class="subhead">Thresholds</h3>
    <div class="table-wrap"><table class="data-table compact">
      <thead><tr><th>Direction</th><th class="num">Minimum score</th></tr></thead>
      <tbody>${thresholdRows}</tbody>
    </table></div>
    ${groupRows ? `<h3 class="subhead">Groups</h3>
    <div class="table-wrap"><table class="data-table compact">
      <thead><tr><th>Group</th><th class="num">Weight</th><th class="num">Threshold</th><th class="num">Criteria</th></tr></thead>
      <tbody>${groupRows}</tbody>
    </table></div>` : ""}
    <h3 class="subhead">Criteria <span class="count">${criteria.length}</span></h3>
    ${critRows ? `<div class="table-wrap"><table class="data-table compact crit-table">
      <thead><tr><th>Criterion</th><th>Level</th><th>Condition</th></tr></thead>
      <tbody>${critRows}</tbody>
    </table></div>` : `<p class="empty-note">No criteria yet. This profile accepts every candidate with score 100.</p>`}
  </section>`;
}

export function profileView(ctx) {
  const { store, route } = ctx;
  const profile = store.getProfile(route.id);
  if (!profile) return notFoundView(ctx);
  const persona = getPersona(ctx);
  const acting = !!persona && persona.id === profile.id;
  const errors = profileErrors(ctx, profile);
  let pd;
  try {
    pd = E.projectDetailed(persona ?? null, profile, store.standardsMap, store.relations);
  } catch (e) {
    return `<section class="view"><div class="banner danger"><div>Projection failed: ${esc(e.message)}</div></div></section>`;
  }
  const showPair = !!persona && persona.id !== profile.id;
  const canEdit = !!persona && persona.id === profile.id;
  const viewerLabel = !persona ? "Anonymous" : acting ? "owner" : esc(U.displayName(persona));
  const pEnc = encodeURIComponent(profile.id);
  const tabDefs = acting ? [["profile", "Profile"], ["filters", "Filters"]] : [["profile", "Profile"], ["compatibility", "Compatibility"]];
  const allowedTabs = tabDefs.map(([key]) => key);
  const tab = allowedTabs.includes(ctx.ui.profileTab) ? ctx.ui.profileTab : "profile";

  let visNote;
  if (!persona) visNote = `<p class="section-note">Anonymous view shows only fields with access yes. Viewer conditions fall to their else branch. Pick a persona in the sidebar to roleplay visibility and filters.</p>`;
  else if (acting) visNote = `<p class="section-note">Owner view shows every field regardless of access rules.</p>`;
  else visNote = `<p class="section-note">Projection for ${esc(U.displayName(persona))}: public fields, unlocked match-only fields, and conditions resolved against ${esc(U.displayName(persona))}'s raw profile values.</p>`;

  const profileBody = acting
    ? `<section class="section visibility-section">
    ${visibleFieldsTableHTML(pd)}
    ${hiddenFieldsTableHTML(pd.hidden, viewerLabel)}
  </section>`
    : `<section class="section visibility-section">
    <div class="section-head"><h2>Seen by ${viewerLabel}</h2><span class="meta">${pd.visible.length} visible, ${pd.hidden.length} hidden</span></div>
    ${visNote}
    ${visibleFieldsTableHTML(pd)}
    ${hiddenFieldsTableHTML(pd.hidden, viewerLabel)}
  </section>`;
  const compatibilityNote = !persona
    ? "Pick a persona under Acting as in the sidebar to compare compatibility with this profile."
    : "Compatibility is not available for this profile.";
  const compatibilityBody = showPair
    ? pairSectionHTML(ctx, persona, profile)
    : `<section class="section"><div class="section-head"><h2>Compatibility</h2></div><p class="empty-note">${esc(compatibilityNote)}</p></section>`;
  const filtersBody = ownFiltersHTML(profile, pEnc);
  const body = tab === "filters" ? filtersBody : tab === "compatibility" ? compatibilityBody : profileBody;
  const tabs = tabDefs
    .map(([key, label]) => `<button class="tab${tab === key ? " active" : ""}" data-action="profile-tab" data-tab="${key}" role="tab" aria-selected="${tab === key}">${label}</button>`)
    .join("");

  return `<section class="view">
    <a class="back-link" href="#/search">${icon("arrowLeft", 14)} Search</a>
    <div class="page-head">
      <div class="profile-head-main">
        ${U.avatarHTML(profile, "lg")}
        <div>
          <h1>${esc(U.displayName(profile))} ${acting ? `<span class="tag info">Acting as</span>` : ""}</h1>
          <div class="meta-row"><code class="pid">${esc(profile.id)}</code>${standardTags(profile)}${U.validityBadge(errors)}</div>
        </div>
      </div>
      <div class="actions">
        ${canEdit ? `<a class="btn" href="#/profile/${pEnc}/edit">${icon("edit", 15)} Edit fields</a>` : ""}
      </div>
    </div>
    ${errors.length ? `<div class="banner danger"><div><strong>This profile has validation errors.</strong> It is still evaluated on a best-effort basis. ${canEdit ? `<a href="#/profile/${pEnc}/edit">Fix in the editor</a>` : ""}${U.renderErrorList(errors)}</div></div>` : ""}
    <div class="tabs" role="tablist" aria-label="Profile sections">${tabs}</div>
    <div class="detail-grid single">${body}</div>
  </section>`;
}
