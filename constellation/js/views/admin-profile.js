import * as E from "../engine.js";
import * as F from "../filters.js";
import * as U from "../ui.js";
import { esc, icon } from "../ui.js";
import { getPersona, profileErrors, typeLabel, standardTags, notFoundView } from "../views.js";


function resolvedTagHTML(f, self) {
  if (self) return U.accessBadgeHTML({ access: f.rawAccess }, f.def);
  const eff = f.resolved;
  const kind = U.kindOfMode(eff.mode);
  let label = eff.mode;
  if (f.revealedBy && eff.mode === "match-only") label = "match-only (unlocked)";
  else if (eff.mode === "match-only" && eff.revealOn === "mutual-match") label = "match-only, mutual-match";
  return `<span class="tag kind-${kind}" title="${esc(accessResolutionTitle(f, self))}">${esc(label)}</span>`;
}

function accessResolutionTitle(f, self) {
  if (self) return "Owner view: every field is readable by its owner";
  const src = f.source === "profile" ? "set on profile" : f.source === "standard-default" ? "standard defaultAccess" : "default when unset";
  const cond = f.trace?.length ? `, conditional branch applied` : "";
  return `Resolved from ${src}${cond}. Effective mode: ${f.resolved.mode}`;
}

function accessNoteText(f, self) {
  if (self) return U.describeRawAccess({ access: f.rawAccess }, f.def).detail;
  const src = f.source === "profile" ? "set on profile" : f.source === "standard-default" ? "standard defaultAccess" : "default when unset";
  const cond = f.trace?.length ? ", conditional branch applied" : "";
  const reveal = f.revealedBy && f.resolved.mode === "match-only" ? `, unlocked by ${f.revealedBy}` : "";
  return `Resolved from ${src}${cond}${reveal}.`;
}

function visibleFieldsTableHTML(pd) {
  if (pd.visible.length === 0) return `<p class="empty-note">No fields are visible to this viewer.</p>`;
  const rows = pd.visible.map((f) => {
    const def = f.def;
    return `<tr>
      <td>
        <div class="field-name">${esc(def?.label ?? f.key)}</div>
        <div class="field-key"><code>${esc(f.key)}</code> <span class="muted small">${esc(typeLabel(def))}</span></div>
      </td>
      <td>${U.renderValuesHTML(def, f.values)}</td>
      <td>${resolvedTagHTML(f, pd.isSelf)}<div class="cell-note">${esc(accessNoteText(f, pd.isSelf))}</div></td>
    </tr>`;
  }).join("");
  return `<div class="table-wrap"><table class="data-table fields-table">
    <thead><tr><th>Field</th><th>Value</th><th>Access</th></tr></thead>
    <tbody>${rows}</tbody>
  </table></div>`;
}

function hiddenFieldsTableHTML(hidden, viewerLabel) {
  if (hidden.length === 0) return "";
  const rows = hidden.map((f) => {
    const traceTitle = f.trace?.length ? JSON.stringify(f.trace.map((t) => ({ condition: t.condition, result: t.result })), null, 2) : "";
    return `<tr>
      <td>
        <div class="field-name">${esc(f.def?.label ?? f.key)}</div>
        <div class="field-key"><code>${esc(f.key)}</code></div>
      </td>
      <td><span class="tag kind-${U.kindOfMode(f.resolved.mode)}">${esc(f.resolved.mode)}</span></td>
      <td>${esc(f.reason.text)}${f.trace?.length ? ` <span class="meta" title="${esc(traceTitle)}">(conditional)</span>` : ""}</td>
    </tr>`;
  }).join("");
  return `<div class="hidden-block">
    <h3 class="hidden-title">Hidden from ${viewerLabel} <span class="count">${hidden.length}</span></h3>
    <div class="table-wrap"><table class="data-table hidden-table">
      <thead><tr><th>Field</th><th>Resolved access</th><th>Reason</th></tr></thead>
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

function relationBarHTML(ctx, persona, profile, rel) {
  const state = rel?.state ?? "none";
  let tag = "";
  let info = "";
  let buttons = "";
  if (state === "none") {
    tag = `<span class="tag neutral">No relation</span>`;
    info = `Match-only fields with revealOn mutual-accept stay locked until both sides accept.`;
    buttons = `<button class="btn sm primary" data-action="rel" data-rel="request">${icon("handshake", 13)} Request match</button>
      <button class="btn sm" data-action="rel" data-rel="force" title="Set relation to matched immediately">Force match</button>
      <button class="btn sm danger-text" data-action="rel" data-rel="block">${icon("shield", 13)} Block</button>`;
  } else if (state === "requested") {
    if (rel.requestedBy === persona.id) {
      tag = `<span class="tag warn">Requested by you</span>`;
      info = `${U.displayName(profile)} has not accepted yet. Switch persona to ${U.displayName(profile)} to accept or decline.`;
      buttons = `<button class="btn sm" data-action="rel" data-rel="cancel">Cancel request</button>
        <button class="btn sm" data-action="rel" data-rel="force">Force match</button>
        <button class="btn sm danger-text" data-action="rel" data-rel="block">${icon("shield", 13)} Block</button>`;
    } else {
      tag = `<span class="tag warn">Requested by ${esc(U.displayName(profile))}</span>`;
      info = `Accept to become matched and unlock match-only fields with revealOn mutual-accept.`;
      buttons = `<button class="btn sm primary" data-action="rel" data-rel="accept">${icon("check", 13)} Accept match</button>
        <button class="btn sm" data-action="rel" data-rel="decline">Decline</button>
        <button class="btn sm danger-text" data-action="rel" data-rel="block">${icon("shield", 13)} Block</button>`;
    }
  } else if (state === "matched") {
    tag = `<span class="tag ok">${icon("handshake", 12)} Matched</span>`;
    info = `Match-only fields with revealOn mutual-accept are unlocked for both sides.`;
    buttons = `<button class="btn sm" data-action="rel" data-rel="unmatch">Unmatch</button>
      <button class="btn sm danger-text" data-action="rel" data-rel="block">${icon("shield", 13)} Block</button>`;
  } else if (state === "blocked") {
    tag = `<span class="tag danger">${icon("shield", 12)} Blocked</span>`;
    info = `Blocked profiles never appear in each other's search results.`;
    buttons = `<button class="btn sm" data-action="rel" data-rel="unblock">Unblock</button>`;
  }
  return `<div class="relation-bar" data-other-id="${esc(profile.id)}">
    <div class="rel-info">${tag}<span class="meta">${info}</span></div>
    <div class="rel-actions">${buttons}</div>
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
  const rel = store.relationBetween(persona.id, profile.id);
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
    ${relationBarHTML(ctx, persona, profile, rel)}
    <div class="verdict-grid">
      ${verdictCellHTML("Forward", `${viewerName} to ${ownerName}: A's filters on B`, f.pass, f.score, fNotes)}
      ${verdictCellHTML("Backward", `${viewerName} from ${ownerName}: B's filters on A`, b.pass, b.score, bNotes)}
      ${verdictCellHTML("Mutual", "Both directions in mutual mode", m.pass, m.score, mNotes)}
    </div>
    <div class="tabs" role="tablist">${tabs}</div>
    <div class="pair-detail">${detail}</div>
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
  const canEdit = true;
  const viewerLabel = !persona ? "Anonymous" : acting ? "owner" : esc(U.displayName(persona));
  const pEnc = encodeURIComponent(profile.id);
  const tab = ["profile", "compatibility", "raw"].includes(ctx.ui.profileTab) ? ctx.ui.profileTab : "profile";

  let visNote;
  if (!persona) visNote = `<p class="section-note">Anonymous view shows only fields with access yes. Viewer conditions fall to their else branch. Pick a persona in the sidebar to roleplay visibility and filters.</p>`;
  else if (acting) visNote = `<p class="section-note">Owner view shows every field regardless of access rules. Access labels show what each field is configured as.</p>`;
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
  const compatibilityBody = showPair
    ? pairSectionHTML(ctx, persona, profile)
    : `<section class="section">
        <div class="section-head"><h2>Pair evaluation</h2></div>
        <p class="empty-note">${acting ? "You are viewing your own profile. Pick another persona in the sidebar to see what they see and to compare filters." : "Pick a persona in the sidebar to see visibility, search results and pair evaluation for this profile."}</p>
      </section>`;
  const rawBody = `<section class="section raw-json">
    <div class="section-head"><h2>Raw profile JSON</h2><span class="meta">${Object.keys(profile.fields ?? {}).length} fields, ${profile.filters ? "filters present" : "no filters"}</span></div>
    <div class="raw-tools"><button class="btn sm" data-action="copy-json" data-id="${esc(profile.id)}">${icon("copy", 14)} Copy JSON</button></div>
    <pre class="json-block">${esc(JSON.stringify(profile, null, 2))}</pre>
  </section>`;
  const body = tab === "compatibility" ? compatibilityBody : tab === "raw" ? rawBody : profileBody;
  const tabs = [["profile", "Profile"], ["compatibility", "Compatibility"], ["raw", "Raw JSON"]]
    .map(([key, label]) => `<button class="tab${tab === key ? " active" : ""}" data-action="profile-tab" data-tab="${key}" role="tab" aria-selected="${tab === key}">${label}</button>`)
    .join("");

  return `<section class="view">
    <a class="back-link" href="#/profiles">${icon("arrowLeft", 14)} Profiles</a>
    <div class="page-head">
      <div class="profile-head-main">
        ${U.avatarHTML(profile, "lg")}
        <div>
          <h1>${esc(U.displayName(profile))} ${acting ? `<span class="tag info">Acting as</span>` : ""}</h1>
          <div class="meta-row"><code class="pid">${esc(profile.id)}</code>${standardTags(profile)}${U.validityBadge(errors)}</div>
        </div>
      </div>
      <div class="actions">
        ${acting ? `<span class="btn disabled">${icon("user", 15)} Acting as this user</span>` : `<button class="btn primary" data-action="act-as" data-id="${esc(profile.id)}">${icon("user", 15)} Act as ${esc(U.displayName(profile))}</button>`}
        ${canEdit ? `<a class="btn" href="#/profile/${pEnc}/edit">${icon("edit", 15)} Edit fields</a>` : ""}
        <button class="btn" data-action="duplicate-profile" data-id="${esc(profile.id)}">${icon("copy", 15)} Duplicate</button>
        <button class="btn" data-action="export-profile" data-id="${esc(profile.id)}">${icon("download", 15)} Export</button>
        <button class="btn danger-text" data-action="delete-profile" data-id="${esc(profile.id)}">${icon("trash", 15)} Delete</button>
      </div>
    </div>
    ${errors.length ? `<div class="banner danger"><div><strong>This profile has validation errors.</strong> It is still evaluated on a best-effort basis. ${canEdit ? `<a href="#/profile/${pEnc}/edit">Fix in the editor</a>` : ""}${U.renderErrorList(errors)}</div></div>` : ""}
    <div class="tabs" role="tablist" aria-label="Profile sections">${tabs}</div>
    <div class="detail-grid single">${body}</div>
  </section>`;
}
