import fs from "node:fs";
import path from "node:path";
import { cleanFlow, flowProblem } from "./flow.js";

/**
 * What Sloth adds to the app's settings: one small JSON file beside the app's own data. Where it lives is
 * the caller's business.
 */

const SKIP_LABEL = "Sloth: skip";

const DEFAULTS = {
  /**
   * The projects Sloth works, one flow each: `{ project, cwd, board: { id, number, owner, title, url, fieldId }, flow, paused }`.
   * `project` is the app's key of a project — `github.com/owner/name` — whose cards on `board` the flow moves,
   * and `cwd` its folder on this computer, where its sessions start;
   * `flow` is the task flow on that board's columns — see `flow.js`. Each flow is paused and resumed on its own.
   */
  flows: [],
  provider: "claudeAgent",
  /** The model of every step that names none of its own. */
  model: "claude-opus-5-5",
  maxActive: 2,
  pollSeconds: 60,
  /** How often a card may come to the same step before a person is asked. */
  maxVisits: 3,
  /** Cards with this label are left alone. */
  skipLabel: SKIP_LABEL,
};

const int = (v, fallback, min) =>
  Number.isFinite(Number(v)) && Number(v) >= min ? Math.floor(Number(v)) : fallback;
const text = (v, fallback) => (typeof v === "string" && v.trim() ? v.trim() : fallback);

function boardOf(b) {
  if (!b || !b.id || !b.fieldId) return null;
  return {
    id: String(b.id),
    number: Number(b.number) || 0,
    owner: String(b.owner ?? ""),
    title: String(b.title ?? ""),
    url: String(b.url ?? ""),
    fieldId: String(b.fieldId),
  };
}

/** The GitHub repository — `owner/name`, in lower case — behind a T3 Code project key, or null. */
export const repoOf = (project) =>
  /^github\.com\/([^/\s]+\/[^/\s]+)$/.exec(String(project ?? "").toLowerCase())?.[1] ?? null;

/** One flow per project. */
function flowsOf(c) {
  const seen = new Set();
  const out = [];
  for (const f of Array.isArray(c.flows) ? c.flows : []) {
    const project = text(f?.project, "").toLowerCase();
    const board = boardOf(f?.board);
    const flow = cleanFlow(f?.flow);
    if (!repoOf(project) || !board || !flow || seen.has(project)) continue;
    seen.add(project);
    out.push({ project, cwd: text(f.cwd, ""), board, flow, paused: f.paused === true });
  }
  return out;
}

/** Whatever was saved or typed, made into a config Sloth can run on; anything missing gets its default. */
export function normalize(input) {
  const c = input ?? {};
  const d = DEFAULTS;
  return {
    flows: flowsOf(c),
    provider: text(c.provider, d.provider),
    model: text(c.model, d.model),
    maxActive: int(c.maxActive, d.maxActive, 1),
    pollSeconds: int(c.pollSeconds, d.pollSeconds, 15),
    maxVisits: int(c.maxVisits, d.maxVisits, 1),
    skipLabel: text(c.skipLabel, d.skipLabel),
  };
}

/** The flows Sloth works now: not paused, able to run, and of a project that has a folder here. */
export const runnable = (c) => c.flows.filter((f) => !f.paused && f.cwd && !flowProblem(f.flow));
/** Ready to work: at least one project with a flow that can run. */
export const isConfigured = (c) => runnable(c).length > 0;

export function load(file) {
  try {
    return normalize(JSON.parse(fs.readFileSync(file, "utf8")));
  } catch {
    return normalize({});
  }
}

export function save(file, config) {
  const c = normalize(config);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(c, null, 2)}\n`);
  fs.renameSync(tmp, file);
  return c;
}
