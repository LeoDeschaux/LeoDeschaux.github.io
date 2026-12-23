import * as E from "./engine.js";
import * as F from "./filters.js";
import * as U from "./ui.js";
import { Store } from "./store.js";
import * as V from "./views.js";
import * as UserSearch from "./views/user-search.js";
import * as AdminSearch from "./views/admin-search.js";
import * as UserProfile from "./views/user-profile.js";
import * as AdminProfile from "./views/admin-profile.js";

const store = new Store();
const ui = {
  mode: localStorage.getItem("constellation.mode") === "admin" ? "admin" : "user",
  personaId: localStorage.getItem("constellation.persona") || null,
  profileFilter: "",
  searchQuery: "",
  searchMode: "forward",
  editTab: "fields",
  profileTab: "profile",
  filtersRawOpen: false,
  pairDir: "forward",
  modal: null,
  newId: null,
};
let route = parseRoute();
let pendingEditTab = null;

// ---------------------------------------------------------------------------
// Routing & shell
// ---------------------------------------------------------------------------

function parseRoute() {
  const raw = location.hash.replace(/^#\/?/, "");
  let parts;
  try {
    parts = raw.split("/").filter(Boolean).map(decodeURIComponent);
  } catch {
    parts = [];
  }
  if (parts.length === 0 || parts[0] === "profiles") return { name: "profiles" };
  if (parts[0] === "search") return { name: "search" };
  if (parts[0] === "standards") return { name: "standards" };
  if (parts[0] === "new") return { name: "new" };
  if (parts[0] === "profile" && parts[1]) {
    return parts[2] === "edit" ? { name: "edit", id: parts[1] } : { name: "profile", id: parts[1] };
  }
  return { name: "profiles" };
}

function genId() {
  let id;
  do {
    id = "user-" + Math.floor(Math.random() * 0xffff).toString(16).padStart(4, "0");
  } while (store.getProfile(id));
  return id;
}

function setPersona(id) {
  if (id && !store.getProfile(id)) id = null;
  ui.personaId = id || null;
  if (ui.personaId) localStorage.setItem("constellation.persona", ui.personaId);
  else localStorage.removeItem("constellation.persona");
}

function isAdminMode() {
  return ui.mode === "admin";
}

function setMode(mode) {
  ui.mode = mode === "admin" ? "admin" : "user";
  localStorage.setItem("constellation.mode", ui.mode);
  ui.modal = null;
}

function personaMenuEls() {
  const menu = document.getElementById("persona-menu");
  if (!menu) return null;
  return {
    menu,
    trigger: document.getElementById("persona-trigger"),
    search: document.getElementById("persona-search"),
    options: [...menu.querySelectorAll(".persona-option")],
    noResults: document.getElementById("persona-no-results"),
  };
}

function visiblePersonaOptions(options) {
  return options.filter((o) => !o.hidden);
}

function setActivePersonaOption(option) {
  const els = personaMenuEls();
  if (!els) return;
  els.options.forEach((o) => o.classList.toggle("active", o === option));
  if (option) {
    els.search.setAttribute("aria-activedescendant", option.id);
    option.scrollIntoView({ block: "nearest" });
  } else {
    els.search.removeAttribute("aria-activedescendant");
  }
}

function filterPersonaOptions() {
  const els = personaMenuEls();
  if (!els) return;
  const terms = searchKey(els.search.value).trim().split(/\s+/).filter(Boolean);
  const active = els.options.find((o) => o.classList.contains("active"));
  els.options.forEach((o) => {
    const hay = o.dataset.search ?? "";
    o.hidden = !terms.every((t) => hay.includes(t));
  });
  const visible = visiblePersonaOptions(els.options);
  els.noResults.hidden = visible.length > 0;
  setActivePersonaOption(active && !active.hidden ? active : visible[0] ?? null);
}

function openPersonaMenu() {
  const els = personaMenuEls();
  if (!els || !els.menu.hidden) return;
  els.menu.hidden = false;
  els.trigger.setAttribute("aria-expanded", "true");
  els.search.value = "";
  els.options.forEach((o) => { o.hidden = false; });
  els.noResults.hidden = true;
  const selected = els.options.find((o) => o.classList.contains("selected")) ?? els.options[0] ?? null;
  setActivePersonaOption(selected);
  els.search.focus();
}

function closePersonaMenu({ focusTrigger = false } = {}) {
  const els = personaMenuEls();
  if (!els || els.menu.hidden) return;
  els.menu.hidden = true;
  els.trigger.setAttribute("aria-expanded", "false");
  els.search.removeAttribute("aria-activedescendant");
  els.options.forEach((o) => o.classList.remove("active"));
  if (focusTrigger) els.trigger.focus();
}

function togglePersonaMenu() {
  const els = personaMenuEls();
  if (!els) return;
  if (els.menu.hidden) openPersonaMenu();
  else closePersonaMenu({ focusTrigger: true });
}

function movePersonaActive(delta) {
  const els = personaMenuEls();
  if (!els) return;
  const visible = visiblePersonaOptions(els.options);
  if (!visible.length) return;
  const cur = visible.findIndex((o) => o.classList.contains("active"));
  const next = cur < 0 ? (delta > 0 ? 0 : visible.length - 1) : (cur + delta + visible.length) % visible.length;
  setActivePersonaOption(visible[next]);
}

function choosePersona(nextId) {
  nextId = nextId || null;
  if (nextId === (ui.personaId || null)) {
    closePersonaMenu({ focusTrigger: true });
    return;
  }
  const onMyProfile = !!ui.personaId && (
    (route.name === "profile" && route.id === ui.personaId) ||
    (!isAdminMode() && route.name === "edit" && route.id === ui.personaId)
  );
  setPersona(nextId);
  if (onMyProfile && nextId) {
    const target = `#/profile/${encodeURIComponent(nextId)}`;
    if (location.hash !== target) history.replaceState(null, "", target);
  }
  render();
}

function editProfile() {
  if (route.name !== "edit") return null;
  if (!isAdminMode() && ui.personaId !== route.id) return null;
  return store.getProfile(route.id);
}

function navItem(href, label, active, ic, title = "") {
  return `<a class="nav-item${active ? " active" : ""}" href="${href}"${title ? ` title="${U.esc(title)}"` : ""}${active ? ' aria-current="page"' : ""}>${U.icon(ic, 16)}<span>${label}</span></a>`;
}

function searchKey(s) {
  return String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function personaOptionHTML(p, index, selected) {
  const name = U.lowerFirst(U.displayName(p));
  const search = searchKey(`${name} ${p.id}`);
  return `<button type="button" role="option" tabindex="-1" id="persona-option-${index}" class="persona-option${selected ? " selected" : ""}" data-persona-id="${U.esc(p.id)}" data-search="${U.esc(search)}" aria-selected="${selected ? "true" : "false"}">
    <span class="persona-option-main"><span class="persona-option-name">${U.esc(name)}</span><span class="persona-option-id">${U.esc(p.id)}</span></span>${selected ? U.icon("check", 14) : ""}
  </button>`;
}

function shellHTML(ctx, view) {
  const persona = V.getPersona(ctx);
  const admin = isAdminMode();
  const selectedLabel = persona ? `${U.lowerFirst(U.displayName(persona))} (${persona.id})` : "anonymous (public view)";
  const anonSelected = !persona;
  const personaOptions = `
          <button type="button" role="option" tabindex="-1" id="persona-option-0" class="persona-option${anonSelected ? " selected" : ""}" data-persona-id="" data-search="anonymous public view" aria-selected="${anonSelected ? "true" : "false"}">
            <span class="persona-option-main"><span class="persona-option-name">anonymous (public view)</span></span>${anonSelected ? U.icon("check", 14) : ""}
          </button>
          ${V.sortedProfiles(store).map((p, i) => personaOptionHTML(p, i + 1, p.id === ui.personaId)).join("")}`;
  const name = route.name;
  const myProfileActive = !!persona && (name === "profile" || name === "edit") && route.id === persona.id;
  const profilesActive = admin && ["profiles", "profile", "edit", "new"].includes(name) && !myProfileActive;
  const searchActive = name === "search" || (!admin && ["profile", "new"].includes(name) && !myProfileActive);
  const myProfileHref = persona ? `#/profile/${encodeURIComponent(persona.id)}` : "#/search";
  return `
  <div class="app-shell">
    <aside class="sidebar">
      <div class="brand-row">
        <a class="brand" href="${admin ? "#/profiles" : "#/search"}">Constellation</a>
        <select id="mode-select" class="input mode-select" data-bind="mode" aria-label="Mode">
          <option value="user" ${admin ? "" : "selected"}>user</option>
          <option value="admin" ${admin ? "selected" : ""}>admin</option>
        </select>
      </div>
      <div class="sidebar-block">
        <a class="btn sm primary sidebar-create" href="#/new">${U.icon("plus", 14)} Create account</a>
        <label class="field-label" for="persona-trigger">Acting as</label>
        <div class="persona-picker" data-persona-picker>
          <button type="button" id="persona-trigger" class="input persona-trigger" aria-haspopup="listbox" aria-expanded="false" aria-controls="persona-menu" title="${U.esc(selectedLabel)}">
            <span class="persona-trigger-label">${U.esc(selectedLabel)}</span>
            ${U.icon("chevronDown", 14, "persona-chevron")}
          </button>
          <div id="persona-menu" class="persona-menu" hidden>
            <div class="persona-search">
              ${U.icon("search", 14)}
              <input id="persona-search" class="input persona-search-input" type="text" placeholder="Search name or id" aria-label="Search profiles" aria-controls="persona-options" aria-autocomplete="list" autocomplete="off" spellcheck="false">
            </div>
            <div id="persona-options" class="persona-options" role="listbox" aria-label="Profiles">${personaOptions}
            </div>
            <p id="persona-no-results" class="persona-no-results" hidden>No profiles match.</p>
          </div>
        </div>
        <p class="sidebar-hint">Sets whose visibility rules and filters this view uses.</p>
      </div>
      <nav class="nav" aria-label="Main">
        ${navItem("#/search", "Search", searchActive, "search")}
        ${navItem(myProfileHref, "My Profile", myProfileActive, "user", persona ? "" : "Select a persona under Acting as to open your profile")}
        ${admin ? navItem("#/profiles", "Profiles", profilesActive, "users") : ""}
        ${admin ? navItem("#/standards", "Standards", name === "standards", "book") : ""}
      </nav>
      <div class="sidebar-block">
        <span id="save-indicator" class="save-state">${V.saveIndicatorHTML(store.saveState)}</span>
      </div>
    </aside>
    <main class="content">${view}</main>
  </div>
  <input type="file" id="import-file-input" accept="application/json,.json" hidden>
  <div id="modal-root">${V.modalHTML(ctx)}</div>`;
}

function syncAccessSections(dlg, mode) {
  const show = {
    directions: ["yes", "match-only", "matching-filters"].includes(mode),
    reveal: mode === "match-only",
    conditional: mode === "conditional",
    default: mode === "default",
    no: mode === "no",
  };
  dlg.querySelectorAll(".access-section").forEach((sec) => {
    sec.hidden = !show[sec.dataset.section];
  });
}

function render() {
  route = parseRoute();
  if (ui.personaId && !store.getProfile(ui.personaId)) setPersona(null);
  if (!isAdminMode()) {
    if (route.name === "profiles" || route.name === "standards") {
      history.replaceState(null, "", "#/search");
      route = { name: "search" };
    } else if (route.name === "edit" && route.id !== ui.personaId) {
      history.replaceState(null, "", `#/profile/${encodeURIComponent(route.id)}`);
      route = { name: "profile", id: route.id };
    }
  }
  if (route.name === "new" && !ui.newId) ui.newId = genId();
  const ctx = { store, ui, route };
  let view;
  switch (route.name) {
    case "profile": {
      const p = store.getProfile(route.id);
      view = (isAdminMode() ? AdminProfile : UserProfile).profileView(ctx);
      document.title = `${p ? U.displayName(p) : "Not found"} | Constellation`;
      break;
    }
    case "edit": {
      view = V.editView(ctx);
      document.title = `Edit ${store.getProfile(route.id) ? U.displayName(store.getProfile(route.id)) : ""} | Constellation`;
      break;
    }
    case "new":
      view = V.newProfileView(ctx);
      document.title = `${isAdminMode() ? "New profile" : "Create account"} | Constellation`;
      break;
    case "search":
      view = (isAdminMode() ? AdminSearch : UserSearch).searchView(ctx);
      document.title = "Search | Constellation";
      break;
    case "standards":
      view = V.standardsView(ctx);
      document.title = "Standards | Constellation";
      break;
    default:
      view = V.profilesView(ctx);
      document.title = "Profiles | Constellation";
  }
  const app = document.getElementById("app");
  app.innerHTML = shellHTML(ctx, view);
  const dlg = document.querySelector("#modal-root dialog");
  if (dlg) {
    dlg.showModal();
    dlg.addEventListener("close", () => {
      if (ui.modal) {
        ui.modal = null;
        const mr = document.getElementById("modal-root");
        if (mr) mr.innerHTML = "";
      }
    });
    const checked = dlg.querySelector('input[name="access-mode"]:checked');
    if (checked) syncAccessSections(dlg, checked.value);
  }
}

// ---------------------------------------------------------------------------
// Toasts & small helpers
// ---------------------------------------------------------------------------

function toast(msg, kind = "info") {
  const box = document.getElementById("toasts");
  if (!box) return;
  const el = document.createElement("div");
  el.className = `toast ${kind}`;
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => {
    el.classList.add("leaving");
    setTimeout(() => el.remove(), 180);
  }, 2800);
}

async function copyText(text, okMsg = "Copied") {
  try {
    await navigator.clipboard.writeText(text);
    toast(okMsg);
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      toast(okMsg);
    } catch {
      toast("Copy failed", "error");
    }
    ta.remove();
  }
}

function refreshSearchResults() {
  const el = document.getElementById("search-results");
  if (!el) return;
  const mod = isAdminMode() ? AdminSearch : UserSearch;
  el.innerHTML = mod.searchResultsHTML({ store, ui, route });
}

function refreshProfileGrid() {
  const el = document.getElementById("profile-grid");
  if (el) el.innerHTML = V.profilesTableHTML({ store, ui, route });
}

function refreshValidationUI() {
  const profile = editProfile();
  if (!profile) return;
  const errors = V.profileErrors({ store, ui, route }, profile);
  const banner = document.getElementById("validation-banner");
  if (banner) banner.innerHTML = V.validationBannerHTML(errors);
  const badge = document.getElementById("edit-validity-badge");
  if (badge) badge.innerHTML = U.validityBadge(errors);
}

function rowErrorEl(key) {
  return [...document.querySelectorAll("[data-row-error]")].find((el) => el.dataset.rowError === key) ?? null;
}

// ---------------------------------------------------------------------------
// Actions: profiles
// ---------------------------------------------------------------------------

function duplicateProfile(id) {
  const src = store.getProfile(id);
  if (!src) return;
  const copy = JSON.parse(JSON.stringify(src));
  const base = `${src.id}-copy`;
  let nid = base;
  let n = 2;
  while (store.getProfile(nid)) nid = `${base}-${n++}`;
  copy.id = nid;
  const dn = copy.fields?.display_name?.values;
  if (Array.isArray(dn) && typeof dn[0] === "string") dn[0] = `${dn[0]} (copy)`.slice(0, 60);
  store.upsertProfile(copy);
  store.persist();
  toast(`Duplicated as ${nid}`);
  location.hash = `#/profile/${encodeURIComponent(nid)}/edit`;
}

function deleteProfile(id) {
  const p = store.getProfile(id);
  if (!p) return;
  if (!confirm(`Delete profile "${U.displayName(p)}" (${id})?\nRelations involving it are removed too.`)) return;
  store.deleteProfile(id);
  if (ui.personaId === id) setPersona(null);
  store.persist();
  toast("Profile deleted", "error");
  if (route.name === "profile" || route.name === "edit") {
    const target = "#/profiles";
    if (location.hash === target) render();
    else location.hash = target;
  } else {
    store.emit();
  }
}

function exportProfile(id) {
  const p = store.getProfile(id);
  if (!p) return;
  const blob = new Blob([JSON.stringify(p, null, 2) + "\n"], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${id.replace(/[^a-zA-Z0-9._-]+/g, "_")}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast("Exported profile JSON");
}

async function resetWorkspace() {
  if (!confirm("Reset the workspace to examples/*.json and clear all relations?\nYour edits and added profiles will be lost.")) return;
  try {
    await store.resetWorkspace();
    if (ui.personaId && !store.getProfile(ui.personaId)) setPersona(null);
    if (route.name === "profile" || route.name === "edit") {
      if (!store.getProfile(route.id)) location.hash = "#/profiles";
    }
    toast("Workspace reset to examples");
  } catch (e) {
    toast(e.message, "error");
  }
}

async function handleImportFile(input) {
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("file must contain a JSON object");
    if (typeof parsed.id !== "string" || parsed.id.trim() === "") throw new Error("profile needs a non-empty string id");
    if (parsed.fields === undefined) parsed.fields = {};
    if (!parsed.fields || typeof parsed.fields !== "object" || Array.isArray(parsed.fields)) throw new Error("fields must be an object");
    if (parsed.schemaVersion === undefined) parsed.schemaVersion = 1;
    const existing = store.getProfile(parsed.id);
    if (existing && !confirm(`A profile with id "${parsed.id}" already exists. Replace it?`)) return;
    store.upsertProfile(parsed);
    store.persist();
    store.emit();
    toast(`Imported "${parsed.id}"`);
  } catch (e) {
    toast(`Import failed: ${e.message}`, "error");
  }
}

// ---------------------------------------------------------------------------
// Actions: relation
// ---------------------------------------------------------------------------

function handleRelation(rel) {
  const ctx = { store, ui, route };
  const persona = V.getPersona(ctx);
  const profile = route.name === "profile" ? store.getProfile(route.id) : null;
  if (!persona || !profile || persona.id === profile.id) return;
  const a = persona.id, b = profile.id;
  switch (rel) {
    case "request":
      store.requestMatch(a, b);
      toast(`Requested to match ${U.displayName(profile)}`);
      break;
    case "cancel":
      store.cancelOrDecline(a, b);
      toast("Request cancelled");
      break;
    case "accept":
      store.acceptMatch(a, b);
      toast(`Matched with ${U.displayName(profile)}`);
      break;
    case "decline":
      store.cancelOrDecline(a, b);
      toast("Request declined");
      break;
    case "unmatch":
      store.unmatch(a, b);
      toast("Unmatched");
      break;
    case "block":
      store.block(a, b);
      toast(`Blocked ${U.displayName(profile)}`, "error");
      break;
    case "unblock":
      store.unblock(a, b);
      toast("Unblocked");
      break;
    case "force":
      store.forceMatch(a, b);
      toast(`Forced match with ${U.displayName(profile)}`);
      break;
    default:
      return;
  }
  store.emit();
}

// ---------------------------------------------------------------------------
// Actions: editor
// ---------------------------------------------------------------------------

function handleStandardToggle(el) {
  const profile = editProfile();
  if (!profile) return;
  const ref = el.value;
  let refs = Array.isArray(profile.standards) ? profile.standards.slice() : [];
  if (el.checked) {
    if (!refs.includes(ref)) refs.push(ref);
  } else {
    refs = refs.filter((r) => r !== ref);
  }
  profile.standards = refs;
  store.persist();
  store.emit();
}

function handleScalarInput(el) {
  const profile = editProfile();
  if (!profile) return;
  const key = el.dataset.key, idx = Number(el.dataset.index), vtype = el.dataset.vtype, card = el.dataset.card;
  const entry = profile.fields?.[key];
  if (!entry) return;
  const raw = el.value;
  let v;
  if (vtype === "number") {
    if (raw === "") v = "";
    else {
      v = Number(raw);
      if (Number.isNaN(v)) return;
    }
  } else {
    v = raw;
  }
  let values = Array.isArray(entry.values) ? entry.values.slice() : [];
  if (card === "many") {
    while (values.length <= idx) values.push("");
    values[idx] = v;
  } else {
    values = raw === "" ? [] : [v];
  }
  entry.values = values;
  store.persist();
  refreshValidationUI();
}

function handleScalarBlur(el) {
  const profile = editProfile();
  if (!profile) return;
  const key = el.dataset.key, idx = Number(el.dataset.index), card = el.dataset.card;
  if (card !== "many" || el.value !== "") return;
  const entry = profile.fields?.[key];
  if (!entry || !Array.isArray(entry.values) || idx >= entry.values.length) return;
  entry.values.splice(idx, 1);
  store.persist();
  store.emit();
}

function handleScalarSelect(el) {
  const profile = editProfile();
  if (!profile) return;
  const key = el.dataset.key, idx = Number(el.dataset.index), vtype = el.dataset.vtype, card = el.dataset.card;
  const entry = profile.fields?.[key];
  if (!entry) return;
  const raw = el.value;
  const v = raw === "" ? null : vtype === "boolean" ? raw === "true" : raw;
  let values = Array.isArray(entry.values) ? entry.values.slice() : [];
  if (card === "many") {
    if (raw === "") values.splice(idx, 1);
    else values[idx] = v;
  } else {
    values = raw === "" ? [] : [v];
  }
  entry.values = values;
  store.persist();
  store.emit();
}

function handleJsonValuesInput(el) {
  const profile = editProfile();
  if (!profile) return;
  const key = el.dataset.key;
  const entry = profile.fields?.[key];
  if (!entry) return;
  const errEl = rowErrorEl(key);
  let parsed;
  try {
    parsed = JSON.parse(el.value);
    if (!Array.isArray(parsed)) throw new Error("expected a JSON array of values");
  } catch (err) {
    if (errEl) errEl.textContent = `Invalid JSON values: ${err.message}`;
    return;
  }
  if (errEl) errEl.textContent = "";
  entry.values = parsed;
  store.persist();
  refreshValidationUI();
}

function handleAddStandardField() {
  const profile = editProfile();
  if (!profile) return;
  const sel = document.getElementById("standard-field-pick");
  if (!sel || !sel.value) {
    toast("Choose a standard field first", "error");
    return;
  }
  const key = sel.value;
  if (profile.fields?.[key]) {
    toast("Field already present", "error");
    return;
  }
  if (!profile.fields) profile.fields = {};
  profile.fields[key] = { values: [] };
  ui.modal = null;
  store.persist();
  store.emit();
  toast(`Added field "${key}"`);
}

function handleAddValue(key) {
  const profile = editProfile();
  const entry = profile?.fields?.[key];
  if (!entry) return;
  const def = E.buildDefs(profile, store.standardsMap).get(key);
  if (!def) return;
  const vals = Array.isArray(entry.values) ? entry.values : [];
  let v = "";
  if (def.type === "choice") v = Array.isArray(def.options) && def.options.length ? def.options[0] : "";
  else if (def.type === "boolean") v = false;
  else if (def.type === "number") v = 0;
  else if (def.type === "location") v = { lat: 0, lng: 0 };
  else if (E.MEDIA_TYPES.includes(def.type)) v = { src: "" };
  entry.values = [...vals, v];
  store.persist();
  store.emit();
}

function handleRemoveValue(key, index) {
  const profile = editProfile();
  const entry = profile?.fields?.[key];
  if (!entry || !Array.isArray(entry.values)) return;
  entry.values.splice(index, 1);
  store.persist();
  store.emit();
}

function handleRemoveField(key) {
  const profile = editProfile();
  if (!profile || !profile.fields || !(key in profile.fields)) return;
  delete profile.fields[key];
  store.persist();
  store.emit();
  toast(`Removed field "${key}"`);
}

function handleFiltersApply() {
  const ta = document.getElementById("filters-json");
  const errEl = document.getElementById("filters-error");
  const profile = editProfile();
  if (!ta || !errEl || !profile) return;
  let parsed;
  try {
    parsed = JSON.parse(ta.value);
  } catch (e) {
    errEl.innerHTML = U.renderErrorList([`Invalid JSON: ${e.message}`]);
    return;
  }
  const errors = [];
  E.validateFilters(parsed, "filters", errors);
  if (errors.length) {
    errEl.innerHTML = U.renderErrorList(errors);
    return;
  }
  if (parsed && typeof parsed === "object" && !Array.isArray(parsed) && Object.keys(parsed).length === 0) delete profile.filters;
  else profile.filters = parsed;
  store.persist();
  store.emit();
  toast("Filters applied");
}

function handleFiltersFormat() {
  const ta = document.getElementById("filters-json");
  const errEl = document.getElementById("filters-error");
  if (!ta) return;
  try {
    ta.value = JSON.stringify(JSON.parse(ta.value), null, 2);
    if (errEl) errEl.textContent = "";
  } catch (e) {
    if (errEl) errEl.innerHTML = U.renderErrorList([`Invalid JSON: ${e.message}`]);
  }
}

function handleFiltersClear() {
  const profile = editProfile();
  if (!profile) return;
  if (!confirm("Clear all filters from this profile? The profile will accept everyone with score 100.")) return;
  delete profile.filters;
  store.persist();
  store.emit();
  toast("Filters cleared");
}

function filtersInfo(profile) {
  return {
    defs: E.buildDefs(profile, store.standardsMap),
    selfKeys: Object.keys(profile.fields ?? {}),
  };
}

function filterNodeFromEl(el) {
  const profile = editProfile();
  if (!profile) return null;
  const filters = F.ensureFilters(profile);
  const loc = F.resolveNodePath(filters, el.dataset.path);
  if (!loc || !E.isPlainObject(loc.node)) return null;
  return { profile, filters, node: loc.node, parent: loc.parent, key: loc.key };
}

function refreshFilterErrors() {
  const profile = editProfile();
  if (!profile) return;
  const filters = profile.filters === undefined ? {} : profile.filters;
  const scopes = F.filterErrorScopes(filters);
  const setErrors = (el, errors) => {
    const next = errors && errors.length ? U.renderErrorList(errors) : "";
    if (el.innerHTML !== next) el.innerHTML = next;
  };
  document.querySelectorAll("[data-filter-error]").forEach((el) => {
    const key = el.dataset.filterError;
    if (key === "thresholds") setErrors(el, scopes.thresholds);
    else if (key === "groups") setErrors(el, scopes.groupsGeneral);
    else if (key === "criteria") setErrors(el, scopes.criteriaGeneral);
    else setErrors(el, scopes.general);
  });
  document.querySelectorAll("[data-crit-error]").forEach((el) => setErrors(el, scopes.criteria.get(String(el.dataset.critError))));
  document.querySelectorAll("[data-group-error]").forEach((el) => setErrors(el, scopes.groups.get(el.dataset.groupError)));
  refreshValidationUI();
}

function parseFilterScalar(raw, type) {
  if (type === "number") {
    const s = String(raw ?? "").trim();
    if (s === "") return { ok: true, value: undefined };
    const n = Number(s);
    if (!Number.isFinite(n)) return { ok: false };
    return { ok: true, value: n };
  }
  if (type === "boolean") {
    if (raw === "") return { ok: true, value: undefined };
    return { ok: true, value: raw === "true" };
  }
  if (type === "choice" || type === "date" || type === "datetime") {
    if (raw === "") return { ok: true, value: undefined };
    return { ok: true, value: raw };
  }
  if (type === "json") {
    const s = String(raw ?? "").trim();
    if (s === "") return { ok: true, value: undefined };
    try {
      return { ok: true, value: JSON.parse(s) };
    } catch {
      return { ok: false };
    }
  }
  return { ok: true, value: raw };
}

function handleFilterInput(el) {
  const profile = editProfile();
  if (!profile) return;
  const kind = el.dataset.filterEdit;
  if (kind === "threshold") {
    const filters = F.ensureFilters(profile);
    const key = el.dataset.key;
    if (!["forward", "backward", "mutual"].includes(key)) return;
    const raw = el.value.trim();
    if (raw === "") {
      if (E.isPlainObject(filters.thresholds)) {
        delete filters.thresholds[key];
        if (Object.keys(filters.thresholds).length === 0) delete filters.thresholds;
      }
    } else {
      const n = Number(raw);
      if (!Number.isFinite(n)) return;
      if (!E.isPlainObject(filters.thresholds)) filters.thresholds = {};
      filters.thresholds[key] = n;
    }
    store.persist();
    refreshFilterErrors();
    return;
  }
  if (kind === "group-weight" || kind === "group-threshold") {
    const filters = F.ensureFilters(profile);
    const name = el.dataset.group;
    if (!name) return;
    if (!E.isPlainObject(filters.groups)) filters.groups = {};
    let cfg = filters.groups[name];
    if (!E.isPlainObject(cfg)) {
      cfg = {};
      filters.groups[name] = cfg;
    }
    const prop = kind === "group-weight" ? "weight" : "threshold";
    const raw = el.value.trim();
    if (raw === "") delete cfg[prop];
    else {
      const n = Number(raw);
      if (!Number.isFinite(n)) return;
      cfg[prop] = n;
    }
    store.persist();
    refreshFilterErrors();
    return;
  }
  const ctxNode = filterNodeFromEl(el);
  if (!ctxNode) return;
  const { profile: prof, node } = ctxNode;
  const info = filtersInfo(prof);
  if (kind === "criterion-id") {
    const raw = el.value;
    if (raw === "") delete node.id;
    else node.id = raw;
  } else if (kind === "criterion-weight") {
    const raw = el.value.trim();
    if (raw === "") delete node.weight;
    else {
      const n = Number(raw);
      if (!Number.isFinite(n)) return;
      node.weight = n;
    }
  } else if (kind === "crit-value") {
    const def = info.defs.get(node.target) ?? null;
    const type = el.dataset.vtype || def?.type || "text";
    const parsed = parseFilterScalar(el.value, type);
    if (!parsed.ok) return;
    if (parsed.value === undefined) delete node.value;
    else node.value = parsed.value;
  } else if (kind === "crit-in-item") {
    const def = info.defs.get(node.target) ?? null;
    const type = el.dataset.vtype || def?.type || "text";
    const parsed = parseFilterScalar(el.value, type);
    if (!parsed.ok) return;
    const idx = Number(el.dataset.index);
    if (!Number.isInteger(idx) || idx < 0) return;
    let arr;
    if (Array.isArray(node.value)) arr = node.value;
    else {
      arr = [];
      node.value = arr;
    }
    while (arr.length <= idx) arr.push(null);
    arr[idx] = parsed.value === undefined ? null : parsed.value;
  } else if (kind === "crit-range" || kind === "crit-count-range") {
    const def = info.defs.get(node.target) ?? null;
    const type = el.dataset.vtype || (kind === "crit-count-range" ? "number" : def?.type ?? "number");
    const bound = Number(el.dataset.bound);
    if (bound !== 0 && bound !== 1) return;
    const parsed = parseFilterScalar(el.value, type);
    if (!parsed.ok) return;
    let arr;
    if (Array.isArray(node.value)) arr = node.value.slice();
    else arr = [null, null];
    while (arr.length < 2) arr.push(null);
    arr[bound] = parsed.value === undefined ? null : parsed.value;
    node.value = arr;
  } else if (kind === "crit-count") {
    const parsed = parseFilterScalar(el.value, "number");
    if (!parsed.ok) return;
    if (parsed.value === undefined) delete node.value;
    else node.value = parsed.value;
  } else if (kind === "crit-km") {
    if (!E.isPlainObject(node.value)) node.value = { near: { lat: 0, lng: 0 } };
    const raw = el.value.trim();
    if (raw === "") delete node.value.km;
    else {
      const n = Number(raw);
      if (!Number.isFinite(n)) return;
      node.value.km = n;
    }
  } else if (kind === "crit-near-lat" || kind === "crit-near-lng") {
    if (!E.isPlainObject(node.value)) node.value = { km: 50 };
    if (!E.isPlainObject(node.value.near)) node.value.near = { lat: 0, lng: 0 };
    const raw = el.value.trim();
    const n = raw === "" ? 0 : Number(raw);
    if (!Number.isFinite(n)) return;
    node.value.near[kind === "crit-near-lat" ? "lat" : "lng"] = n;
  } else {
    return;
  }
  store.persist();
  refreshFilterErrors();
}

function handleGroupRename(el) {
  const profile = editProfile();
  if (!profile) return;
  const filters = F.ensureFilters(profile);
  const oldName = el.dataset.group;
  const newName = el.value.trim();
  if (newName === oldName) return;
  const res = F.renameGroup(filters, oldName, newName);
  if (!res.ok) {
    toast(res.error, "error");
    store.emit();
    return;
  }
  store.persist();
  store.emit();
  toast(`Renamed group to "${newName}"`);
}

function handleFilterChange(el) {
  const profile = editProfile();
  if (!profile) return;
  const kind = el.dataset.filterEdit;
  if (kind === "group-name") {
    handleGroupRename(el);
    return;
  }
  const ctxNode = filterNodeFromEl(el);
  if (!ctxNode) return;
  const { profile: prof, node } = ctxNode;
  const info = filtersInfo(prof);
  const def = info.defs.get(node.target) ?? null;
  switch (kind) {
    case "criterion-level": {
      const level = el.value === "preferred" ? "preferred" : "required";
      node.level = level;
      if (level === "required") {
        delete node.weight;
        delete node.group;
      }
      store.persist();
      store.emit();
      break;
    }
    case "crit-group": {
      const raw = el.value.trim();
      if (raw === "" || raw === "default") delete node.group;
      else node.group = raw;
      store.persist();
      store.emit();
      break;
    }
    case "crit-target": {
      const newKey = el.value.trim();
      if (newKey === (node.target ?? "")) return;
      const oldDef = info.defs.get(node.target) ?? null;
      const newDef = info.defs.get(newKey) ?? null;
      F.setLeafTarget(node, newKey, newDef, oldDef, info);
      store.persist();
      store.emit();
      break;
    }
    case "crit-op": {
      if (!el.value) return;
      F.applyOpChange(node, el.value, def, info);
      store.persist();
      store.emit();
      break;
    }
    case "node-kind": {
      F.setNodeKind(node, el.value, info);
      store.persist();
      store.emit();
      break;
    }
    case "crit-quantifier": {
      if (el.value === "" || el.value === "any") delete node.quantifier;
      else node.quantifier = el.value;
      store.persist();
      refreshFilterErrors();
      break;
    }
    case "crit-onmissing": {
      if (el.value === "") delete node.onMissing;
      else node.onMissing = el.value;
      store.persist();
      refreshFilterErrors();
      break;
    }
    case "crit-source": {
      if (el.value === "ref") {
        const ref = F.defaultRefFor(node.op, def, { ...info, preferredKey: node.target });
        if (!ref) {
          toast("No profile field is available for a reference", "error");
          store.emit();
          return;
        }
        node.value = ref;
      } else {
        const v = F.defaultOperand(node.op, def, { ...info, preferredKey: node.target });
        if (v === undefined) delete node.value;
        else node.value = v;
      }
      store.persist();
      store.emit();
      break;
    }
    case "crit-ref": {
      const key = el.value;
      if (!key) return;
      if (el.dataset.purpose === "near") {
        if (!E.isPlainObject(node.value)) node.value = { km: 50 };
        node.value.near = F.makeRef(key);
      } else {
        node.value = F.makeRef(key);
      }
      store.persist();
      store.emit();
      break;
    }
    case "crit-near-mode": {
      if (!E.isPlainObject(node.value)) node.value = { km: 50 };
      if (el.value === "ref") {
        const ref = F.defaultRefFor("within-km", def, { ...info, preferredKey: node.target });
        if (!ref) {
          toast("No profile field is available for a reference", "error");
          store.emit();
          return;
        }
        node.value.near = ref;
      } else {
        node.value.near = { lat: 0, lng: 0 };
      }
      store.persist();
      store.emit();
      break;
    }
    case "crit-select-value": {
      const type = el.dataset.vtype || def?.type || "text";
      if (el.value === "") delete node.value;
      else if (type === "boolean") node.value = el.value === "true";
      else node.value = el.value;
      store.persist();
      refreshFilterErrors();
      break;
    }
    case "crit-in-item-select": {
      const idx = Number(el.dataset.index);
      if (!Number.isInteger(idx) || idx < 0) return;
      let arr;
      if (Array.isArray(node.value)) arr = node.value;
      else {
        arr = [];
        node.value = arr;
      }
      while (arr.length <= idx) arr.push(null);
      const type = el.dataset.vtype || def?.type || "text";
      arr[idx] = el.value === "" ? null : type === "boolean" ? el.value === "true" : el.value;
      store.persist();
      refreshFilterErrors();
      break;
    }
    case "crit-in-chip": {
      const wrap = el.closest(".chip-set");
      if (!wrap) return;
      const selected = [...wrap.querySelectorAll('input[type="checkbox"]:checked')].map((i) => i.value);
      node.value = selected;
      wrap.querySelectorAll(".check-chip").forEach((lbl) => {
        const inp = lbl.querySelector("input");
        if (inp) lbl.classList.toggle("checked", inp.checked);
      });
      store.persist();
      refreshFilterErrors();
      break;
    }
    default:
      break;
  }
}

function handleAddCriterion(level) {
  const profile = editProfile();
  if (!profile) return;
  const filters = F.ensureFilters(profile);
  if (!Array.isArray(filters.criteria)) filters.criteria = [];
  const info = filtersInfo(profile);
  const node = F.newCriterion(filters, info, level);
  filters.criteria.push(node);
  store.persist();
  store.emit();
  toast(level === "preferred" ? "Preferred criterion added" : "Required criterion added");
}

function handleRemoveCriterion(path) {
  const profile = editProfile();
  if (!profile) return;
  const filters = F.ensureFilters(profile);
  const loc = F.resolveNodePath(filters, path);
  if (!loc) return;
  if (Array.isArray(loc.parent)) loc.parent.splice(loc.key, 1);
  else if (loc.parent && loc.key === "not") delete loc.parent.not;
  else return;
  if (Array.isArray(filters.criteria) && filters.criteria.length === 0) delete filters.criteria;
  if (Object.keys(filters).length === 0) delete profile.filters;
  store.persist();
  store.emit();
  toast("Criterion removed");
}

function handleDuplicateCriterion(path) {
  const profile = editProfile();
  if (!profile) return;
  const filters = F.ensureFilters(profile);
  if (!Array.isArray(filters.criteria)) return;
  const loc = F.resolveNodePath(filters, path);
  if (!loc || loc.parent !== filters.criteria || !E.isPlainObject(loc.parent[loc.key])) return;
  const idx = loc.key;
  const clone = JSON.parse(JSON.stringify(loc.parent[idx]));
  const base = typeof clone.id === "string" && clone.id ? clone.id : "criterion";
  const used = new Set(filters.criteria.map((c) => c?.id).filter((x) => typeof x === "string"));
  let nid = `${base}-copy`;
  let n = 2;
  while (used.has(nid)) nid = `${base}-copy-${n++}`;
  clone.id = nid;
  filters.criteria.splice(idx + 1, 0, clone);
  store.persist();
  store.emit();
  toast("Criterion duplicated");
}

function handleMoveCriterion(path, dir) {
  const profile = editProfile();
  if (!profile) return;
  const filters = F.ensureFilters(profile);
  if (!Array.isArray(filters.criteria)) return;
  const loc = F.resolveNodePath(filters, path);
  if (!loc || loc.parent !== filters.criteria) return;
  const arr = filters.criteria;
  const idx = loc.key;
  const target = dir === "up" ? idx - 1 : dir === "down" ? idx + 1 : idx;
  if (target < 0 || target >= arr.length || target === idx) return;
  const [item] = arr.splice(idx, 1);
  arr.splice(target, 0, item);
  store.persist();
  store.emit();
}

function handleAddCritChild(path) {
  const profile = editProfile();
  if (!profile) return;
  const filters = F.ensureFilters(profile);
  const loc = F.resolveNodePath(filters, path);
  if (!loc || !E.isPlainObject(loc.node)) return;
  const node = loc.node;
  const kind = F.nodeKind(node);
  const child = F.defaultNestedLeaf(filtersInfo(profile));
  if (kind === "not") node.not = child;
  else if (kind === "all" || kind === "any") {
    if (!Array.isArray(node[kind])) node[kind] = [];
    node[kind].push(child);
  } else return;
  store.persist();
  store.emit();
}

function handleAddCritItem(path) {
  const profile = editProfile();
  if (!profile) return;
  const filters = F.ensureFilters(profile);
  const loc = F.resolveNodePath(filters, path);
  if (!loc || !E.isPlainObject(loc.node)) return;
  const node = loc.node;
  const def = filtersInfo(profile).defs.get(node.target) ?? null;
  if (!Array.isArray(node.value)) node.value = [];
  node.value.push(F.defaultScalar(def));
  store.persist();
  store.emit();
}

function handleRemoveCritItem(path, index) {
  const profile = editProfile();
  if (!profile) return;
  const filters = F.ensureFilters(profile);
  const loc = F.resolveNodePath(filters, path);
  if (!loc || !E.isPlainObject(loc.node) || !Array.isArray(loc.node.value)) return;
  if (!Number.isInteger(index) || index < 0 || index >= loc.node.value.length) return;
  loc.node.value.splice(index, 1);
  store.persist();
  store.emit();
}

function handleAddGroup() {
  const profile = editProfile();
  if (!profile) return;
  const filters = F.ensureFilters(profile);
  const name = F.uniqueGroupName(filters);
  if (!E.isPlainObject(filters.groups)) filters.groups = {};
  filters.groups[name] = { weight: 1, threshold: 0 };
  store.persist();
  store.emit();
  toast(`Added group "${name}"`);
}

function handleRemoveGroup(name) {
  const profile = editProfile();
  if (!profile) return;
  const filters = F.ensureFilters(profile);
  if (!name || !E.isPlainObject(filters.groups) || !Object.prototype.hasOwnProperty.call(filters.groups, name)) return;
  delete filters.groups[name];
  if (Object.keys(filters.groups).length === 0) delete filters.groups;
  store.persist();
  store.emit();
  toast(`Removed group settings for "${name}"`);
}

function handleRawApply() {
  const ta = document.getElementById("raw-json");
  const errEl = document.getElementById("raw-error");
  if (!ta || !errEl || !editProfile()) return;
  let parsed;
  try {
    parsed = JSON.parse(ta.value);
  } catch (e) {
    errEl.innerHTML = U.renderErrorList([`Invalid JSON: ${e.message}`]);
    return;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    errEl.innerHTML = U.renderErrorList(["Profile must be a JSON object."]);
    return;
  }
  if (typeof parsed.id !== "string" || parsed.id.trim() === "") {
    errEl.innerHTML = U.renderErrorList(["Profile needs a non-empty string id."]);
    return;
  }
  if (parsed.fields === undefined) parsed.fields = {};
  if (!parsed.fields || typeof parsed.fields !== "object" || Array.isArray(parsed.fields)) {
    errEl.innerHTML = U.renderErrorList(["fields must be an object."]);
    return;
  }
  if (parsed.schemaVersion === undefined) parsed.schemaVersion = 1;
  const oldId = route.id;
  const newId = parsed.id;
  if (newId !== oldId && store.getProfile(newId)) {
    errEl.innerHTML = U.renderErrorList([`Another profile already uses the id "${newId}".`]);
    return;
  }
  store.upsertProfile(parsed, oldId);
  if (newId !== oldId) {
    if (ui.personaId === oldId) setPersona(newId);
    history.replaceState(null, "", `#/profile/${encodeURIComponent(newId)}/edit`);
    route = parseRoute();
  }
  store.persist();
  store.emit();
  const errs = V.profileErrors({ store, ui, route }, parsed);
  toast(errs.length ? `Applied with ${errs.length} validation error${errs.length > 1 ? "s" : ""}` : "Profile applied");
}

function handleRawFormat() {
  const ta = document.getElementById("raw-json");
  const errEl = document.getElementById("raw-error");
  if (!ta) return;
  try {
    ta.value = JSON.stringify(JSON.parse(ta.value), null, 2);
    if (errEl) errEl.textContent = "";
  } catch (e) {
    if (errEl) errEl.innerHTML = U.renderErrorList([`Invalid JSON: ${e.message}`]);
  }
}

function handleRawCopy() {
  const ta = document.getElementById("raw-json");
  if (ta) copyText(ta.value, "Profile JSON copied");
}

function handleAccessApply() {
  const dlg = document.getElementById("modal-dialog");
  const profile = editProfile();
  const key = ui.modal?.key;
  if (!dlg || !profile || !key) return;
  const entry = profile.fields?.[key];
  if (!entry) return;
  const errEl = dlg.querySelector("#access-error");
  const errs = [];
  const mode = dlg.querySelector('input[name="access-mode"]:checked')?.value ?? "default";
  let descriptor;
  if (mode === "default") {
    delete entry.access;
  } else if (mode === "conditional") {
    const text = dlg.querySelector("#access-conditional").value;
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (e) {
      errEl.innerHTML = U.renderErrorList([`Invalid JSON: ${e.message}`]);
      return;
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) || !("when" in parsed)) {
      errEl.innerHTML = U.renderErrorList(["Conditional mode needs a descriptor object with a \"when\" condition."]);
      return;
    }
    E.validateAccessDescriptor(parsed, "access", errs);
    if (errs.length) {
      errEl.innerHTML = U.renderErrorList(errs);
      return;
    }
    descriptor = parsed;
    entry.access = descriptor;
  } else {
    if (mode === "no") {
      descriptor = { mode: "no" };
    } else {
      const dirs = [...dlg.querySelectorAll('input[name="access-direction"]:checked')].map((i) => i.value);
      const ordered = E.DIRECTIONS.filter((d) => dirs.includes(d));
      descriptor = { mode };
      if (mode === "match-only") descriptor.revealOn = dlg.querySelector("#access-reveal")?.value ?? "mutual-accept";
      if (ordered.length !== 3) descriptor.directions = ordered;
    }
    E.validateAccessDescriptor(descriptor, "access", errs);
    if (errs.length) {
      errEl.innerHTML = U.renderErrorList(errs);
      return;
    }
    entry.access = descriptor;
  }
  ui.modal = null;
  store.persist();
  store.emit();
  toast("Access updated");
}

function handleCustomFieldApply() {
  const dlg = document.getElementById("modal-dialog");
  const profile = editProfile();
  if (!dlg || !profile) return;
  const errEl = dlg.querySelector("#cf-error");
  const key = dlg.querySelector("#cf-key").value.trim();
  const type = dlg.querySelector("#cf-type").value;
  const label = dlg.querySelector("#cf-label").value.trim();
  const cardinality = dlg.querySelector("#cf-cardinality").value;
  const optionsRaw = dlg.querySelector("#cf-options").value.trim();
  const constraintsRaw = dlg.querySelector("#cf-constraints").value.trim();
  const errors = [];
  if (!key) errors.push("Field key is required.");
  if (key && profile.fields && Object.prototype.hasOwnProperty.call(profile.fields, key)) errors.push(`Field "${key}" already exists on this profile.`);
  const known = key ? E.buildDefs(profile, store.standardsMap).get(key) : null;
  if (known && known.source === "standard") errors.push(`Field "${key}" is defined by standard ${known.standardRef}; add it with "Add standard field" instead.`);
  let constraints = null;
  if (constraintsRaw) {
    try {
      constraints = JSON.parse(constraintsRaw);
      if (!constraints || typeof constraints !== "object" || Array.isArray(constraints)) {
        errors.push("Constraints must be a JSON object.");
        constraints = null;
      }
    } catch (e) {
      errors.push(`Constraints JSON: ${e.message}`);
    }
  }
  const entry = { type, values: [] };
  if (label) entry.label = label;
  if (cardinality === "many") entry.cardinality = "many";
  if (type === "choice") entry.options = optionsRaw.split(",").map((s) => s.trim()).filter(Boolean);
  if (constraints && Object.keys(constraints).length > 0) entry.constraints = constraints;
  if (key) E.validateFieldDefinition(key, entry, `fields.${key}`, errors, true);
  if (errors.length) {
    errEl.innerHTML = U.renderErrorList(errors);
    return;
  }
  if (!profile.fields) profile.fields = {};
  profile.fields[key] = entry;
  ui.modal = null;
  store.persist();
  store.emit();
  toast(`Added custom field "${key}"`);
}

function handleCreateProfile(form) {
  const id = form.querySelector("#new-id").value.trim();
  if (!id) {
    toast("Profile ID is required", "error");
    return;
  }
  if (store.getProfile(id)) {
    toast(`A profile with id "${id}" already exists`, "error");
    return;
  }
  const cloneId = form.querySelector("#new-clone")?.value ?? "";
  let profile;
  if (cloneId) {
    const src = store.getProfile(cloneId);
    if (!src) {
      toast("Source profile not found", "error");
      return;
    }
    profile = JSON.parse(JSON.stringify(src));
    profile.id = id;
    const dn = profile.fields?.display_name?.values;
    if (Array.isArray(dn) && typeof dn[0] === "string") dn[0] = `${dn[0]} (copy)`.slice(0, 60);
  } else {
    const standards = [...form.querySelectorAll('input[name="new-standard"]:checked')].map((i) => i.value);
    const name = form.querySelector("#new-name").value.trim();
    const ageRaw = form.querySelector("#new-age").value.trim();
    const fields = {};
    if (standards.includes("core@1")) {
      if (name) fields.display_name = { values: [name] };
      if (ageRaw !== "" && !Number.isNaN(Number(ageRaw))) fields.age = { values: [Number(ageRaw)] };
    }
    profile = { schemaVersion: 1, id, standards, fields };
  }
  store.upsertProfile(profile);
  store.persist();
  ui.newId = null;
  if (!isAdminMode()) setPersona(id);
  toast(`${isAdminMode() ? "Profile" : "Account"} "${id}" created`);
  const target = `#/profile/${encodeURIComponent(id)}/edit`;
  if (location.hash === target) render();
  else location.hash = target;
}

// ---------------------------------------------------------------------------
// Event listeners
// ---------------------------------------------------------------------------

const ADMIN_ONLY_ACTIONS = new Set(["import-profile", "reset-workspace", "duplicate-profile", "delete-profile", "export-profile", "rel", "act-as", "raw-apply", "raw-format", "raw-copy", "filters-apply", "filters-format", "copy-json"]);

document.addEventListener("click", (e) => {
  const t = e.target;
  if (!t || typeof t.closest !== "function") return;
  if (t.closest("#persona-trigger")) {
    togglePersonaMenu();
    return;
  }
  const option = t.closest(".persona-option");
  if (option) {
    choosePersona(option.dataset.personaId || null);
    return;
  }
  if (!t.closest("[data-persona-picker]")) closePersonaMenu();
});

document.addEventListener("keydown", (e) => {
  const t = e.target;
  if (!t || typeof t.closest !== "function") return;
  if (t.closest("#persona-trigger")) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      openPersonaMenu();
    }
    return;
  }
  if (!t.closest("#persona-search")) {
    if (e.key === "Escape") closePersonaMenu();
    return;
  }
  const els = personaMenuEls();
  if (!els || els.menu.hidden) return;
  const visible = visiblePersonaOptions(els.options);
  if (e.key === "ArrowDown") {
    e.preventDefault();
    movePersonaActive(1);
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    movePersonaActive(-1);
  } else if (e.key === "Home") {
    e.preventDefault();
    if (visible.length) setActivePersonaOption(visible[0]);
  } else if (e.key === "End") {
    e.preventDefault();
    if (visible.length) setActivePersonaOption(visible[visible.length - 1]);
  } else if (e.key === "Enter") {
    e.preventDefault();
    const active = els.options.find((o) => o.classList.contains("active") && !o.hidden);
    if (active) choosePersona(active.dataset.personaId || null);
  } else if (e.key === "Escape") {
    e.preventDefault();
    closePersonaMenu({ focusTrigger: true });
  } else if (e.key === "Tab") {
    closePersonaMenu({ focusTrigger: true });
  }
});

document.addEventListener("click", async (e) => {
  const el = e.target.closest("[data-action]");
  if (!el || el.disabled) return;
  const action = el.dataset.action;
  if (!isAdminMode() && ADMIN_ONLY_ACTIONS.has(action)) return;
  switch (action) {
    case "act-as": {
      const id = el.dataset.id;
      setPersona(id);
      render();
      const p = store.getProfile(id);
      if (p) toast(`Acting as ${U.displayName(p)}`);
      break;
    }
    case "open-access":
      ui.modal = { type: "access", key: el.dataset.key };
      render();
      break;
    case "close-modal":
      ui.modal = null;
      render();
      break;
    case "access-apply":
      handleAccessApply();
      break;
    case "open-standard-field":
      ui.modal = { type: "standard-field" };
      render();
      break;
    case "open-custom-field":
      ui.modal = { type: "custom-field" };
      render();
      break;
    case "custom-field-apply":
      handleCustomFieldApply();
      break;
    case "edit-tab":
      ui.editTab = el.dataset.tab;
      render();
      break;
    case "profile-tab":
      ui.profileTab = ["profile", "compatibility", "filters", "raw"].includes(el.dataset.tab) ? el.dataset.tab : "profile";
      render();
      break;
    case "edit-filters": {
      const target = `#/profile/${encodeURIComponent(el.dataset.id)}/edit`;
      if (location.hash === target) {
        ui.editTab = "filters";
        render();
      } else {
        pendingEditTab = "filters";
        location.hash = target;
      }
      break;
    }
    case "search-mode":
      ui.searchMode = el.dataset.mode;
      render();
      break;
    case "pair-dir":
      ui.pairDir = el.dataset.dir;
      render();
      break;
    case "add-standard-field-apply":
      handleAddStandardField();
      break;
    case "add-value":
      handleAddValue(el.dataset.key);
      break;
    case "remove-value":
      handleRemoveValue(el.dataset.key, Number(el.dataset.index));
      break;
    case "remove-field":
      handleRemoveField(el.dataset.key);
      break;
    case "duplicate-profile":
      duplicateProfile(el.dataset.id);
      break;
    case "delete-profile":
      deleteProfile(el.dataset.id);
      break;
    case "export-profile":
      exportProfile(el.dataset.id);
      break;
    case "copy-json": {
      const p = store.getProfile(el.dataset.id);
      if (p) copyText(JSON.stringify(p, null, 2), "Profile JSON copied");
      break;
    }
    case "import-profile":
      document.getElementById("import-file-input")?.click();
      break;
    case "reset-workspace":
      await resetWorkspace();
      break;
    case "rel":
      handleRelation(el.dataset.rel);
      break;
    case "filters-apply":
      handleFiltersApply();
      break;
    case "filters-format":
      handleFiltersFormat();
      break;
    case "filters-clear":
      handleFiltersClear();
      break;
    case "add-criterion":
      handleAddCriterion(el.dataset.level === "preferred" ? "preferred" : "required");
      break;
    case "remove-criterion":
      handleRemoveCriterion(el.dataset.path);
      break;
    case "duplicate-criterion":
      handleDuplicateCriterion(el.dataset.path);
      break;
    case "move-criterion":
      handleMoveCriterion(el.dataset.path, el.dataset.dir);
      break;
    case "add-crit-child":
      handleAddCritChild(el.dataset.path);
      break;
    case "add-crit-item":
      handleAddCritItem(el.dataset.path);
      break;
    case "remove-crit-item":
      handleRemoveCritItem(el.dataset.path, Number(el.dataset.index));
      break;
    case "add-group":
      handleAddGroup();
      break;
    case "remove-group":
      handleRemoveGroup(el.dataset.group);
      break;
    case "raw-apply":
      handleRawApply();
      break;
    case "raw-format":
      handleRawFormat();
      break;
    case "raw-copy":
      handleRawCopy();
      break;
    case "noop":
      e.preventDefault();
      break;
    default:
      break;
  }
});

document.addEventListener("input", (e) => {
  const t = e.target;
  if (t?.id === "persona-search") {
    filterPersonaOptions();
    return;
  }
  if (!(t instanceof HTMLElement)) return;
  if (t.dataset.bind === "search-query") {
    ui.searchQuery = t.value;
    refreshSearchResults();
    return;
  }
  if (t.dataset.bind === "profile-filter") {
    ui.profileFilter = t.value;
    refreshProfileGrid();
    return;
  }
  if (t.dataset.edit === "scalar") {
    handleScalarInput(t);
    return;
  }
  if (t.dataset.edit === "json-values") {
    handleJsonValuesInput(t);
    return;
  }
  if (t.dataset.filterEdit) {
    handleFilterInput(t);
    return;
  }
});

document.addEventListener("change", (e) => {
  const t = e.target;
  if (!(t instanceof HTMLElement)) return;
  if (t.matches('[data-bind="mode"]')) {
    const mode = t.value === "admin" ? "admin" : "user";
    if (mode !== ui.mode) {
      setMode(mode);
      toast(mode === "admin" ? "Switched to Admin mode" : "Switched to User mode");
      render();
    }
    return;
  }
  if (t.id === "import-file-input") {
    handleImportFile(t);
    return;
  }
  if (t.matches('input[name="access-mode"]')) {
    const dlg = t.closest("dialog");
    if (dlg) {
      syncAccessSections(dlg, t.value);
      dlg.querySelectorAll(".mode-card").forEach((c) => c.classList.toggle("selected", !!c.querySelector("input")?.checked));
    }
    return;
  }
  if (t.matches('#new-clone')) {
    const box = document.getElementById("new-blank-only");
    if (box) box.hidden = !!t.value;
    return;
  }
  if (t.matches('.modal input[type="checkbox"]')) {
    const lbl = t.closest(".check-chip");
    if (lbl) lbl.classList.toggle("checked", t.checked);
    return;
  }
  if (t.matches('[data-edit="standard-toggle"]')) {
    handleStandardToggle(t);
    return;
  }
  if (t.matches('[data-edit="scalar-select"]')) {
    handleScalarSelect(t);
    return;
  }
  if (t.matches('[data-edit="scalar"]')) {
    handleScalarBlur(t);
    return;
  }
  if (t.dataset.filterEdit) {
    handleFilterChange(t);
    return;
  }
  if (t.matches('input[name="new-standard"]')) {
    const lbl = t.closest(".check-chip");
    if (lbl) lbl.classList.toggle("checked", t.checked);
    return;
  }
});

document.addEventListener("submit", (e) => {
  const form = e.target;
  if (form.id === "new-profile-form") {
    e.preventDefault();
    handleCreateProfile(form);
  }
});

window.addEventListener("hashchange", () => {
  ui.modal = null;
  ui.editTab = pendingEditTab ?? "fields";
  pendingEditTab = null;
  ui.profileTab = "profile";
  ui.filtersRawOpen = false;
  ui.pairDir = "forward";
  render();
  window.scrollTo({ top: 0 });
});

document.addEventListener(
  "toggle",
  (e) => {
    const t = e.target;
    if (t && t.id === "filters-raw") ui.filtersRawOpen = !!t.open;
  },
  true
);

document.addEventListener(
  "error",
  (e) => {
    const t = e.target;
    if (t && t.tagName === "IMG") {
      const fig = t.closest(".media-thumb");
      if (fig) fig.classList.add("has-error");
      const av = t.closest(".avatar-photo");
      if (av) av.classList.add("has-error");
    }
  },
  true
);

store.onSaveState = (state) => {
  const el = document.getElementById("save-indicator");
  if (el) el.innerHTML = V.saveIndicatorHTML(state);
};
store.subscribe(render);

(async function boot() {
  const app = document.getElementById("app");
  app.innerHTML = `<div class="boot"><p>Loading workspace...</p></div>`;
  try {
    await store.init();
  } catch (e) {
    app.innerHTML = `<div class="boot error"><h1>Could not load the workspace</h1><p>${U.esc(e.message)}</p><p>Run <code>python3 serve.py</code> from the repo root, or serve a static build that includes <code>data/state.json</code>.</p></div>`;
    return;
  }
  render();
})();
