import { normalizePair } from "./engine.js";

const STATIC_STATE_URL = "data/state.json";
const STATIC_STORAGE_KEY = "constellation.workspace.v1";

function canUseApi() {
  const host = typeof location !== "undefined" ? location.hostname : "";
  return !String(host || "").endsWith(".github.io");
}

async function fetchStaticState() {
  const res = await fetch(STATIC_STATE_URL, { cache: "no-store" });
  if (!res.ok) throw new Error(`GET ${STATIC_STATE_URL} failed (${res.status})`);
  return res.json();
}

export class Store {
  constructor() {
    this.standards = [];
    this.standardsMap = new Map();
    this.profiles = [];
    this.relations = [];
    this.listeners = new Set();
    this.onSaveState = null;
    this.saveState = "saved";
    this.mode = "api";
    this._saveTimer = null;
    this._saveSeq = 0;
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit() {
    for (const fn of [...this.listeners]) fn();
  }

  applyState(data) {
    this.standards = Array.isArray(data.standards) ? data.standards : [];
    this.standardsMap = new Map(this.standards.map((s) => [`${s.id}@${s.version}`, s]));
    this.profiles = Array.isArray(data.profiles) ? data.profiles : [];
    this.relations = Array.isArray(data.relations) ? data.relations : [];
  }

  async loadStaticState() {
    const base = await fetchStaticState();
    if (!Array.isArray(base.standards) || !Array.isArray(base.profiles)) {
      throw new Error("Static workspace data is missing standards or profiles");
    }
    let saved = null;
    try {
      saved = JSON.parse(localStorage.getItem(STATIC_STORAGE_KEY) || "null");
    } catch {
      saved = null;
    }
    if (saved && Array.isArray(saved.profiles) && Array.isArray(saved.relations)) {
      return { standards: base.standards, profiles: saved.profiles, relations: saved.relations };
    }
    return { standards: base.standards, profiles: base.profiles, relations: Array.isArray(base.relations) ? base.relations : [] };
  }

  async init() {
    let data = null;
    if (canUseApi()) {
      try {
        const res = await fetch("/api/state", { cache: "no-store" });
        if (res.ok) {
          data = await res.json();
          this.mode = "api";
        }
      } catch {
        data = null;
      }
    }
    if (!data) {
      this.mode = "static";
      data = await this.loadStaticState();
    }
    this.applyState(data);
    this.emit();
  }

  getProfile(id) {
    return this.profiles.find((p) => p.id === id) ?? null;
  }

  standardDocs() {
    return this.standards;
  }

  standardFields(std) {
    return std?.fields && typeof std.fields === "object" ? std.fields : {};
  }

  _setSaveState(state) {
    this.saveState = state;
    if (this.onSaveState) this.onSaveState(state);
  }

  persist() {
    clearTimeout(this._saveTimer);
    this._setSaveState("saving");
    this._saveTimer = setTimeout(async () => {
      const seq = ++this._saveSeq;
      if (this.mode === "static") {
        try {
          localStorage.setItem(STATIC_STORAGE_KEY, JSON.stringify({ profiles: this.profiles, relations: this.relations }));
          if (seq === this._saveSeq) this._setSaveState("saved");
        } catch (err) {
          console.error(err);
          if (seq === this._saveSeq) this._setSaveState("error");
        }
        return;
      }
      try {
        const res = await fetch("/api/state", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ profiles: this.profiles, relations: this.relations }),
        });
        if (!res.ok) throw new Error(`PUT /api/state failed (${res.status})`);
        if (seq === this._saveSeq) this._setSaveState("saved");
      } catch (err) {
        console.error(err);
        if (seq === this._saveSeq) this._setSaveState("error");
      }
    }, 250);
  }

  async resetWorkspace() {
    if (this.mode === "static") {
      try {
        localStorage.removeItem(STATIC_STORAGE_KEY);
      } catch {
        // Storage can be unavailable in private contexts; reset still applies in memory.
      }
      this.applyState(await fetchStaticState());
      this._setSaveState("saved");
      this.emit();
      return;
    }
    const res = await fetch("/api/reset", { method: "POST" });
    if (!res.ok) throw new Error(`reset failed (${res.status})`);
    this.applyState(await res.json());
    this._setSaveState("saved");
    this.emit();
  }

  upsertProfile(profile, oldId = null) {
    if (oldId && oldId !== profile.id) {
      this.relations = this.relations.map((r) => {
        const next = { ...r };
        if (next.a === oldId) next.a = profile.id;
        if (next.b === oldId) next.b = profile.id;
        if (next.requestedBy === oldId) next.requestedBy = profile.id;
        const [a, b] = normalizePair(next.a, next.b);
        return { ...next, a, b };
      });
    }
    const key = oldId ?? profile.id;
    const idx = this.profiles.findIndex((p) => p.id === key);
    if (idx >= 0) this.profiles.splice(idx, 1, profile);
    else this.profiles.push(profile);
  }

  deleteProfile(id) {
    this.profiles = this.profiles.filter((p) => p.id !== id);
    this.relations = this.relations.filter((r) => r.a !== id && r.b !== id);
  }

  relationBetween(aId, bId) {
    if (!aId || !bId) return null;
    const [a, b] = normalizePair(aId, bId);
    return this.relations.find((r) => r.a === a && r.b === b) ?? null;
  }

  _removeRelation(aId, bId) {
    const [a, b] = normalizePair(aId, bId);
    this.relations = this.relations.filter((r) => !(r.a === a && r.b === b));
  }

  requestMatch(fromId, toId) {
    this._removeRelation(fromId, toId);
    const [a, b] = normalizePair(fromId, toId);
    this.relations.push({ a, b, state: "requested", requestedBy: fromId, since: new Date().toISOString() });
    this.persist();
  }

  acceptMatch(actorId, otherId) {
    const r = this.relationBetween(actorId, otherId);
    if (!r || r.state !== "requested" || r.requestedBy === actorId) return;
    r.state = "matched";
    delete r.requestedBy;
    r.since = new Date().toISOString();
    this.persist();
  }

  cancelOrDecline(aId, bId) {
    this._removeRelation(aId, bId);
    this.persist();
  }

  unmatch(aId, bId) {
    this._removeRelation(aId, bId);
    this.persist();
  }

  block(actorId, otherId) {
    this._removeRelation(actorId, otherId);
    const [a, b] = normalizePair(actorId, otherId);
    this.relations.push({ a, b, state: "blocked", since: new Date().toISOString() });
    this.persist();
  }

  unblock(aId, bId) {
    this._removeRelation(aId, bId);
    this.persist();
  }

  forceMatch(aId, bId) {
    this._removeRelation(aId, bId);
    const [a, b] = normalizePair(aId, bId);
    this.relations.push({ a, b, state: "matched", since: new Date().toISOString() });
    this.persist();
  }
}
