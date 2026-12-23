// Display helpers: escaping, icons, tags, typed value rendering.

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export function lowerFirst(s) {
  const str = String(s ?? "");
  return str ? str.charAt(0).toLowerCase() + str.slice(1) : str;
}

const ICONS = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  trash: '<path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>',
  chevronDown: '<path d="m6 9 6 6 6-6"/>',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8Z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><path d="m1 1 22 22"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  arrowLeft: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
  arrowRight: '<path d="M5 12h14M12 5l7 7-7 7"/>',
  arrowUp: '<path d="M12 19V5M5 12l7-7 7 7"/>',
  arrowDown: '<path d="M12 5v14M19 12l-7 7-7-7"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>',
  refresh: '<path d="M23 4v6h-6"/><path d="M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  alert: '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"/><path d="M12 9v4M12 17h.01"/>',
  mapPin: '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0Z"/><circle cx="12" cy="10" r="3"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  video: '<path d="m23 7-7 5 7 5V7Z"/><rect x="1" y="5" width="15" height="14" rx="2"/>',
  file: '<path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Z"/><path d="M13 2v7h7"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z"/>',
  sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
  handshake: '<path d="m11 17 2 2a1 1 0 1 0 3-3"/><path d="m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4"/><path d="m21 3 1 11h-2"/><path d="M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3"/><path d="M3 4h8"/>',
};

export function icon(name, size = 16, extraClass = "") {
  const inner = ICONS[name] ?? ICONS.info;
  return `<svg class="icon ${extraClass}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
}

export function hasAccess(entry) {
  return !!entry && Object.prototype.hasOwnProperty.call(entry, "access") && entry.access !== undefined;
}

export function rawAccessOf(entry, def) {
  if (hasAccess(entry)) return { value: entry.access, inherited: false };
  if (def && def.source === "standard" && def.defaultAccess !== undefined) return { value: def.defaultAccess, inherited: true };
  return { value: undefined, inherited: true };
}

export function kindOfMode(mode) {
  return { yes: "yes", "match-only": "match-only", "matching-filters": "filters", no: "no" }[mode] ?? "no";
}

export function describeAccessDescriptor(a) {
  if (a === undefined) return { label: "no", kind: "no", detail: "default access is no when unset" };
  if (typeof a === "string") {
    return { label: a, kind: kindOfMode(a), detail: `mode ${a} with default options` };
  }
  if (a && typeof a === "object" && "when" in a) {
    return { label: "conditional", kind: "conditional", detail: "conditional descriptor with when, then and else" };
  }
  if (a && typeof a === "object") {
    const mode = a.mode;
    const parts = [`mode ${mode}`];
    let label = mode;
    if (mode === "match-only") {
      const ro = a.revealOn ?? "mutual-accept";
      parts.push(`revealOn ${ro}`);
      if (ro !== "mutual-accept") label = `match-only, ${ro}`;
    }
    if (a.directions !== undefined && mode !== "no") {
      const all = ["forward", "backward", "mutual"].every((d) => a.directions.includes(d)) && a.directions.length === 3;
      parts.push(all ? "directions all" : `directions ${a.directions.length ? a.directions.join(", ") : "none"}`);
    }
    return { label, kind: kindOfMode(mode), detail: parts.join(", ") };
  }
  return { label: "invalid", kind: "no", detail: "invalid access descriptor" };
}

export function describeRawAccess(entry, def) {
  const { value, inherited } = rawAccessOf(entry, def);
  const d = describeAccessDescriptor(value);
  return {
    ...d,
    inherited: inherited && value !== undefined,
    unset: value === undefined,
    detail: inherited
      ? value === undefined
        ? d.detail
        : `inherited from standard defaultAccess, ${d.detail}`
      : d.detail,
  };
}

export function accessBadgeHTML(entry, def, { small = false } = {}) {
  const d = describeRawAccess(entry, def);
  const isDefault = d.inherited || d.unset;
  return `<span class="tag kind-${d.kind}${isDefault ? " inherited" : ""}${small ? " small" : ""}" title="${esc(d.detail)}">${esc(d.label)}${isDefault ? ` <span class="tag-suffix">default</span>` : ""}</span>`;
}

export function displayName(profile) {
  if (!profile) return "Unknown";
  const v = profile.fields?.display_name?.values;
  if (Array.isArray(v) && typeof v[0] === "string" && v[0].trim()) return v[0];
  return profile.id ?? "Unnamed";
}

export function initials(name) {
  const parts = String(name ?? "?").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

export function avatarHTML(profile, cls = "") {
  const name = displayName(profile);
  return `<span class="avatar ${cls}" aria-hidden="true">${esc(initials(name))}</span>`;
}

export function profileAvatarHTML(profile, src, cls = "") {
  const name = displayName(profile);
  const safe = safeMediaSrc(src);
  const classes = ["avatar", cls, "avatar-photo"].filter(Boolean).join(" ");
  if (!safe) return `<span class="${classes}" aria-hidden="true">${esc(initials(name))}</span>`;
  return `<span class="${classes}" aria-hidden="true"><img src="${esc(safe)}" alt="" loading="lazy">${esc(initials(name))}</span>`;
}

export function truncate(s, n = 70) {
  s = String(s ?? "");
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}

export function basename(src) {
  const s = String(src ?? "");
  const clean = s.split(/[?#]/)[0];
  const i = clean.lastIndexOf("/");
  return i >= 0 ? clean.slice(i + 1) || "file" : clean || "file";
}

export function safeHref(u) {
  const s = String(u ?? "").trim();
  return /^(javascript|vbscript|data)\s*:/i.test(s) ? "#" : s;
}

export function safeMediaSrc(u) {
  const s = String(u ?? "").trim();
  return /^(javascript|vbscript)\s*:/i.test(s) ? "" : s;
}

export function valueSummary(values, def) {
  if (!Array.isArray(values) || values.length === 0) return "No value";
  const type = def?.type ?? "text";
  if (type === "location") {
    const v = values[0];
    return `${Number(v.lat).toFixed(2)}, ${Number(v.lng).toFixed(2)}`;
  }
  if (["image", "audio", "video", "file"].includes(type)) {
    return `${values.length} ${type}${values.length > 1 ? "s" : ""}`;
  }
  return values
    .map((v) => (typeof v === "string" ? v : type === "boolean" ? String(v) : JSON.stringify(v)))
    .join(", ");
}

function mediaFallback(v, type) {
  const ic = { image: "image", audio: "music", video: "video", file: "file" }[type] ?? "file";
  return `<div class="media-fallback">${icon(ic, 18)}<span class="mf-name">${esc(v.alt || v.title || basename(v.src))}</span><span class="mf-src">${esc(v.src)}</span></div>`;
}

function renderOneValue(type, v) {
  if (v === null || v === undefined) return `<span class="muted">null</span>`;
  switch (type) {
    case "text":
      return `<span class="v-text">${esc(v)}</span>`;
    case "number":
      return `<span class="v-num">${esc(v)}</span>`;
    case "boolean":
      return `<span class="tag">${v ? "true" : "false"}</span>`;
    case "date":
    case "datetime":
      return `<span class="v-date">${icon("calendar", 14)} ${esc(v)}</span>`;
    case "choice":
      return `<span class="tag">${esc(v)}</span>`;
    case "url":
      return `<a class="v-link" href="${esc(safeHref(v))}" target="_blank" rel="noopener noreferrer">${esc(truncate(v, 60))}</a>`;
    case "location": {
      if (!v || typeof v !== "object") return `<span class="v-text">${esc(JSON.stringify(v))}</span>`;
      const parts = [`${Number(v.lat).toFixed(4)}, ${Number(v.lng).toFixed(4)}`];
      if (v.label) parts.push(esc(v.label));
      return `<span class="v-location">${icon("mapPin", 14)} <span>${parts.join(", ")}${v.precisionKm !== undefined ? ` <span class="muted">(±${esc(v.precisionKm)} km)</span>` : ""}</span></span>`;
    }
    case "image": {
      if (!v || typeof v !== "object") return `<span class="v-text">${esc(JSON.stringify(v))}</span>`;
      return `<figure class="media-thumb">${mediaFallback(v, "image")}<img src="${esc(safeMediaSrc(v.src))}" alt="${esc(v.alt || "")}" loading="lazy">${v.alt ? `<figcaption>${esc(v.alt)}</figcaption>` : ""}</figure>`;
    }
    case "audio": {
      if (!v || typeof v !== "object") return `<span class="v-text">${esc(JSON.stringify(v))}</span>`;
      return `<div class="media-audio">${icon("music", 16)}<audio controls preload="none" src="${esc(safeMediaSrc(v.src))}"></audio><span class="mf-name">${esc(v.title || v.alt || basename(v.src))}</span></div>`;
    }
    case "video": {
      if (!v || typeof v !== "object") return `<span class="v-text">${esc(JSON.stringify(v))}</span>`;
      return `<div class="media-video-wrap"><video class="media-video" controls preload="metadata" src="${esc(safeMediaSrc(v.src))}"></video>${v.caption || v.alt ? `<span class="vf-caption">${esc(v.caption || v.alt)}</span>` : ""}</div>`;
    }
    case "file": {
      if (!v || typeof v !== "object") return `<span class="v-text">${esc(JSON.stringify(v))}</span>`;
      return `<a class="v-file" href="${esc(safeHref(v.src))}" target="_blank" rel="noopener noreferrer">${icon("file", 14)} ${esc(v.title || v.alt || basename(v.src))}</a>`;
    }
    default:
      return `<span class="v-text">${esc(typeof v === "string" ? v : JSON.stringify(v))}</span>`;
  }
}

export function renderValuesHTML(def, values) {
  const type = def?.type ?? "text";
  if (!Array.isArray(values) || values.length === 0) {
    return `<span class="no-value">No value</span>`;
  }
  return `<div class="values values-${esc(type)}">${values.map((v) => renderOneValue(type, v)).join("")}</div>`;
}

export function renderErrorList(errors) {
  if (!errors || errors.length === 0) return "";
  return `<ul class="error-list">${errors.map((e) => `<li>${esc(e)}</li>`).join("")}</ul>`;
}

export function validityBadge(errors) {
  if (!errors || errors.length === 0) return `<span class="tag ok">Valid</span>`;
  return `<span class="tag danger">${errors.length} validation error${errors.length > 1 ? "s" : ""}</span>`;
}

export function statusChip(status) {
  if (status === "pass") return `<span class="tag ok">Pass</span>`;
  if (status === "fail") return `<span class="tag danger">Fail</span>`;
  return `<span class="tag neutral">Ignored</span>`;
}

export function verdictChip(label, pass) {
  return `<span class="tag ${pass ? "ok" : "danger"}">${esc(label)} ${pass ? "Pass" : "Fail"}</span>`;
}
