import * as E from "../engine.js";
import * as U from "../ui.js";
import { esc, icon } from "../ui.js";
import { getPersona, sortedProfiles } from "../views.js";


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

function filterSummaryHTML(persona) {
  const f = persona.filters;
  if (!f || (!f.criteria?.length && !f.thresholds && !f.groups)) {
    return `<span class="tag">No filters. Accepts everyone with score 100.</span>`;
  }
  const th = f.thresholds ?? {};
  const crit = Array.isArray(f.criteria) ? f.criteria : [];
  const req = crit.filter((c) => (c.level ?? "required") === "required").length;
  const pref = crit.length - req;
  const groups = Object.keys(f.groups ?? {});
  const tags = [];
  if (th.forward !== undefined || th.backward !== undefined || th.mutual !== undefined) {
    tags.push(`<span class="tag">Thresholds: forward ${E.formatScore(th.forward ?? 0)}, backward ${E.formatScore(th.backward ?? 0)}, mutual ${E.formatScore(th.mutual ?? 0)}</span>`);
  }
  if (crit.length) tags.push(`<span class="tag">${crit.length} criteria: ${req} required, ${pref} preferred</span>`);
  else tags.push(`<span class="tag">No criteria. Accepts everyone.</span>`);
  if (groups.length) tags.push(`<span class="tag">Groups: ${esc(groups.join(", "))}</span>`);
  return tags.join("");
}

function matchSnippet(value, query) {
  const s = String(value ?? "");
  const limit = 64;
  if (s.length <= limit) return s;
  const idx = s.toLowerCase().indexOf(String(query ?? "").toLowerCase());
  if (idx < 0) return U.truncate(s, limit);
  const qLen = Math.max(1, String(query).length);
  const start = Math.max(0, Math.min(s.length - limit, idx - Math.floor((limit - qLen) / 2)));
  const end = Math.min(s.length, start + limit);
  return `${start > 0 ? "…" : ""}${s.slice(start, end)}${end < s.length ? "…" : ""}`;
}

function highlightQuery(snippet, query) {
  const q = String(query ?? "").trim();
  if (!q) return esc(snippet);
  const lower = snippet.toLowerCase();
  const ql = q.toLowerCase();
  let out = "";
  let from = 0;
  while (from < snippet.length) {
    const idx = lower.indexOf(ql, from);
    if (idx < 0) {
      out += esc(snippet.slice(from));
      break;
    }
    out += esc(snippet.slice(from, idx)) + `<mark class="qm-hit">${esc(snippet.slice(idx, idx + q.length))}</mark>`;
    from = idx + q.length;
  }
  return out;
}

function queryMatchesHTML(matches, query) {
  if (!Array.isArray(matches) || matches.length === 0) return "";
  const items = matches.map((m) => {
    const vals = m.values.map((v) => highlightQuery(matchSnippet(v, query), query)).join(", ");
    const full = `${m.label ?? m.key}: ${m.values.join(", ")}`;
    return `<span class="query-match" title="${esc(full)}"><code>${esc(m.key)}</code><span class="qm-values">[${vals}]</span></span>`;
  }).join("");
  return `<div class="query-matches"><span class="qm-label">Matched</span>${items}</div>`;
}

function criterionChipText(c) {
  if (c.hasId) return c.id;
  const childBits = Array.isArray(c.children) && c.children.length
    ? ` (${c.children.map((ch) => ch.reason).join("; ")})`
    : "";
  return `${c.reason}${childBits}`;
}

function criterionTitle(c, prefix = "") {
  const level = c.level === "preferred" ? `Preferred, weight ${c.weight}, group ${c.group}` : "Required";
  const childBits = Array.isArray(c.children) && c.children.length
    ? ` Children: ${c.children.map((ch) => `${ch.status} ${ch.reason}`).join("; ")}`
    : "";
  return `${prefix}${prefix ? " " : ""}${level}. ${c.reason}.${childBits}`;
}

function runOutcomes(run, kind, prefix = "") {
  const out = [];
  const wanted = kind === "pass" ? "pass" : "fail";
  const p = prefix ? `${prefix}: ` : "";
  for (const c of run?.criteria ?? []) {
    if (c.status !== wanted) continue;
    out.push({
      status: wanted,
      label: `${p}${criterionChipText(c)}`,
      title: criterionTitle(c, prefix),
    });
  }
  if (kind === "fail") {
    for (const g of run?.groupsBelow ?? []) {
      out.push({ status: "fail", label: `${p}group ${g} below threshold`, title: `Group ${g} score is below its threshold.` });
    }
    if (run?.thresholdMet === false) {
      out.push({ status: "fail", label: `${p}score ${E.formatScore(run.score)} < threshold ${E.formatScore(run.threshold)}`, title: "Score is below the direction threshold." });
    }
    if (run?.floorMet === false) {
      out.push({ status: "fail", label: `${p}score ${E.formatScore(run.score)} < incoming floor ${E.formatScore(run.incomingFloor)}`, title: "Score is below the incoming floor." });
    }
  }
  return out;
}

function resultOutcomes(r, mode) {
  if (mode === "mutual") {
    return [
      ...runOutcomes(r.pair.mutual.forwardMode, "pass", "forward"),
      ...runOutcomes(r.pair.mutual.backwardMode, "pass", "backward"),
    ];
  }
  return runOutcomes(r.pair.forward, "pass");
}

function rejectedOutcomes(r, mode) {
  const out = [];
  if (r.pair) {
    if (mode === "mutual") {
      out.push(...runOutcomes(r.pair.mutual.forwardMode, "fail", "forward"));
      out.push(...runOutcomes(r.pair.mutual.backwardMode, "fail", "backward"));
      if (r.pair.mutual.thresholdMet === false) {
        out.push({
          status: "fail",
          label: `mutual mean ${E.formatScore(r.pair.mutual.score)} < threshold ${E.formatScore(r.pair.mutual.threshold)}`,
          title: "Mean of both mutual halves is below the mutual threshold.",
        });
      }
    } else {
      out.push(...runOutcomes(r.pair.forward, "fail"));
    }
  } else if (r.reasonKind === "blocked" || r.reasonKind === "error") {
    out.push({ status: "fail", label: r.reason, title: r.reason });
  }
  if (!r.queryOk && r.reasonKind !== "error") {
    out.push({ status: "fail", label: "query: no public field match", title: "Query text has no match in searchable (public) fields." });
  }
  return out;
}

function filterOutcomesHTML(outcomes, label) {
  const seen = new Set();
  const items = outcomes
    .filter((o) => {
      const key = `${o.status}|${o.label}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((o) => `<span class="filter-outcome ${o.status}" title="${esc(o.title)}">${esc(o.label)}</span>`)
    .join("");
  if (!items) return "";
  return `<div class="filter-outcomes" aria-label="${esc(label)}"><span class="fo-label">${esc(label)}</span>${items}</div>`;
}

export function searchResultsHTML(ctx) {
  const { store, ui } = ctx;
  const viewer = getPersona(ctx);
  if (!viewer) return "";
  const mode = ui.searchMode === "mutual" ? "mutual" : "forward";
  let res;
  try {
    res = E.searchProfiles(viewer, store.profiles, store.standardsMap, store.relations, { query: ui.searchQuery ?? "", mode });
  } catch (e) {
    return `<div class="banner danger"><div>Search failed: ${esc(e.message)}</div></div>`;
  }
  const query = String(ui.searchQuery ?? "").trim();
  const resultsHTML = res.results.length
    ? (() => {
        const rows = res.results.map((r, i) => {
          const cand = r.profile;
          let pd;
          try {
            pd = E.projectDetailed(viewer, cand, store.standardsMap, store.relations);
          } catch {
            pd = { visible: [], hidden: [] };
          }
          const p = r.pair;
          const rel = r.relation?.state ?? "none";
          const relTag = rel === "matched" ? `<span class="tag ok" title="Matched">Matched</span>` : rel === "requested" ? `<span class="tag warn" title="Requested">Requested</span>` : "";
          const preview = pd.visible.slice(0, 3).map((f) => `${f.def?.label ?? f.key}: ${U.truncate(U.valueSummary(f.values, f.def), 24)}`).join(", ");
          const pEnc = encodeURIComponent(cand.id);
          return `<tr>
            <td class="num muted">${i + 1}</td>
            <td>
              <div class="result-profile">
                ${U.profileAvatarHTML(cand, firstPhotoSrc(pd.visible), "sm result-avatar")}
                <div class="result-main">
                  <div class="name-cell">
                    <div class="name-main">
                      <a class="name" href="#/profile/${pEnc}">${esc(U.displayName(cand))}</a>
                      <span class="pid">${esc(cand.id)}</span>
                    </div>
                    ${relTag}
                  </div>
                  ${queryMatchesHTML(r.queryMatches, query)}
                  ${filterOutcomesHTML(resultOutcomes(r, mode), "Passed filters")}
                  <div class="muted small preview-line">${pd.visible.length} visible, ${pd.hidden.length} hidden${preview ? `. ${esc(preview)}` : ""}</div>
                </div>
              </div>
            </td>
            <td><span class="tag ${p.forward.pass ? "ok" : "danger"}">${p.forward.pass ? "Pass" : "Fail"}</span></td>
            <td><span class="tag ${p.backward.pass ? "ok" : "danger"}">${p.backward.pass ? "Pass" : "Fail"}</span></td>
            <td><span class="tag ${p.mutual.pass ? "ok" : "danger"}">${p.mutual.pass ? "Pass" : "Fail"}</span></td>
            <td class="num"><strong>${E.formatScore(r.score)}</strong> <span class="muted small">/ 100</span></td>
            <td class="actions-cell"><a class="btn sm" href="#/profile/${pEnc}">Inspect</a></td>
          </tr>`;
        }).join("");
        return `<div class="table-wrap"><table class="data-table results-table">
          <thead><tr><th class="num">#</th><th><span class="profile-col-label">Profile</span></th><th>Forward</th><th>Backward</th><th>Mutual</th><th class="num">Score</th><th></th></tr></thead>
          <tbody>${rows}</tbody>
        </table></div>`;
      })()
    : `<p class="empty-note">No candidates pass ${mode} search${ui.searchQuery?.trim() ? ` for “${esc(ui.searchQuery.trim())}”` : ""}. The list below shows why each profile was not returned.</p>`;
  const rejectedHTML = res.rejected.length
    ? (() => {
        const rows = res.rejected.map((r) => {
          let pd;
          try {
            pd = E.projectDetailed(viewer, r.profile, store.standardsMap, store.relations);
          } catch {
            pd = { visible: [] };
          }
          return `<tr>
            <td><div class="result-profile">
              ${U.profileAvatarHTML(r.profile, firstPhotoSrc(pd.visible), "sm result-avatar")}
              <div class="result-main">
                <div class="name-cell"><div class="name-main"><strong>${esc(U.displayName(r.profile))}</strong><span class="pid">${esc(r.profile.id)}</span></div></div>
                ${filterOutcomesHTML(rejectedOutcomes(r, mode), "Failed filters")}
                ${queryMatchesHTML(r.queryMatches, query)}
              </div>
            </div></td>
            <td class="muted">${esc(r.reason)}</td>
            <td class="actions-cell"><a class="btn sm" href="#/profile/${encodeURIComponent(r.profile.id)}">Inspect</a></td>
          </tr>`;
        }).join("");
        return `<details class="rejected">
        <summary>${res.rejected.length} profile${res.rejected.length > 1 ? "s" : ""} not returned</summary>
        <div class="table-wrap"><table class="data-table compact">
          <thead><tr><th><span class="profile-col-label">Profile</span></th><th>Reason</th><th></th></tr></thead>
          <tbody>${rows}</tbody>
        </table></div>
      </details>`;
      })()
    : "";
  return `<h3 class="results-title">${res.results.length} candidate${res.results.length === 1 ? "" : "s"} returned</h3>${resultsHTML}${rejectedHTML}`;
}

export function searchView(ctx) {
  const { store, ui } = ctx;
  const persona = getPersona(ctx);
  if (!persona) {
    const rows = sortedProfiles(store).map((p) => `<div class="persona-row">
      ${U.profileAvatarHTML(p, projectedPhotoSrc(p, null, store))}
      <div class="persona-main">
        <strong>${esc(U.displayName(p))}</strong>
        <span class="pid">${esc(p.id)}</span>
        <span class="muted small">${Object.keys(p.fields ?? {}).length} fields. ${p.filters?.criteria?.length ? `${p.filters.criteria.length} filter criteria.` : "No filters."}</span>
      </div>
      <button class="btn sm primary" data-action="act-as" data-id="${esc(p.id)}">Act as ${esc(U.displayName(p))}</button>
    </div>`).join("");
    return `<section class="view">
      <div class="page-head"><h1>Search</h1></div>
      <section class="section">
        <div class="section-head"><h2>Pick a persona</h2></div>
        <p class="section-note">Search runs the chosen persona's filters against everyone else and shows each candidate as that persona would see them. The Acting as selector in the sidebar stays in sync.</p>
        ${store.profiles.length ? `<div class="persona-list">${rows}</div>` : `<div class="empty"><p>No profiles yet.</p><a class="btn primary" href="#/new">${icon("plus", 14)} New profile</a></div>`}
      </section>
    </section>`;
  }
  const mode = ui.searchMode === "mutual" ? "mutual" : "forward";
  const fwdTh = persona.filters?.thresholds?.forward ?? 0;
  const help = mode === "forward"
    ? `Forward mode runs ${esc(U.displayName(persona))}'s filters against each candidate, with a score gate of ${E.formatScore(fwdTh)}. Query text matches only public (yes) fields. Hidden match-only and matching-filters fields are still tested by filters as pass or fail.`
    : `Mutual mode requires both filter sets to pass in mutual mode, including the mean threshold. Only fields whose directions include mutual are tested. Query text matches only public (yes) fields.`;
  const pEnc = encodeURIComponent(persona.id);
  return `<section class="view">
    <div class="page-head"><h1>Search</h1></div>
    <section class="section">
      <div class="acting-bar">
        ${U.profileAvatarHTML(persona, projectedPhotoSrc(persona, persona, store))}
        <div class="acting-identity"><strong>${esc(U.displayName(persona))}</strong><code class="pid">${esc(persona.id)}</code></div>
        <div class="actions">
          <a class="btn sm" href="#/profile/${pEnc}">Open profile</a>
          <a class="btn sm" href="#/profile/${pEnc}/edit">Edit filters</a>
        </div>
      </div>
      <div class="filter-summary">${filterSummaryHTML(persona)}</div>
    </section>
    <section class="section">
      <div class="search-controls">
        <div class="grow">
          <label class="field-label" for="search-query">Search public fields</label>
          <input id="search-query" class="input" data-bind="search-query" placeholder="hiking, Lyon, masters" value="${esc(ui.searchQuery ?? "")}" autocomplete="off" spellcheck="false">
        </div>
        <div>
          <span class="field-label">Direction</span>
          <div class="tabs tabs-inline" role="tablist">
            <button class="tab${mode === "forward" ? " active" : ""}" data-action="search-mode" data-mode="forward" role="tab" aria-selected="${mode === "forward"}">Forward</button>
            <button class="tab${mode === "mutual" ? " active" : ""}" data-action="search-mode" data-mode="mutual" role="tab" aria-selected="${mode === "mutual"}">Mutual</button>
          </div>
        </div>
      </div>
      <p class="hint">${help}</p>
      <div id="search-results">${searchResultsHTML(ctx)}</div>
    </section>
  </section>`;
}
