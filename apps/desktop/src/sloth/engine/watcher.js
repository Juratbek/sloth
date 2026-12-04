import fs from "node:fs";
import path from "node:path";
import * as board from "./board.js";
import * as prompts from "./prompts.js";
import { cleanEnv, run } from "./exec.js";
import { repoOf, runnable } from "./config.js";
import { activeCount, helpOf, keyOf, next, nodeOf, pick, startOf } from "./flow.js";

/**
 * The loop: for every project with a flow that is not paused, reads its board, takes the project's cards
 * from the flow's start column — and the ones a person put in a step's own column — while there is room,
 * and moves every card it works along the flow as its sessions answer. A card in the needs-help column
 * waits there for a person, whether Sloth put it there or not. Sessions are read, never waited on, so the loop can
 * stop and start at any point — what it knows is in `state.json`.
 *
 * A card it works: `{ key, project, repo, number, title, url, itemId, node, help, threads: { [node]: thread },
 * seen: { [node]: runId }, visits: { [node]: n }, pr, sentAt, askedAt, note }`. `node` is the
 * agent step it is on, `project` the project whose flow that step belongs to; `help` is set while it
 * waits for a person in the needs-help column.
 */
export class Watcher {
  /** @param {{ config: () => object, stateFile: string, t3: () => import('./t3.js').T3, log: (line: string) => void, changed?: () => void }} o */
  constructor(o) {
    this.config = o.config;
    this.stateFile = o.stateFile;
    this.t3 = o.t3;
    this.log = o.log;
    this.changed = o.changed ?? (() => undefined);
    this.state = { cards: {} };
    this.timer = undefined;
    this.busy = false;
    this.lastTick = undefined;
    this.lastError = undefined;
    this.loaded = undefined;
  }

  file() {
    return this.stateFile;
  }

  load() {
    const file = this.file();
    if (this.loaded === file) return;
    this.loaded = file;
    try {
      const s = JSON.parse(fs.readFileSync(file, "utf8"));
      this.state = { cards: s.cards ?? {} };
    } catch {
      this.state = { cards: {} };
    }
  }

  save() {
    const file = this.file();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(this.state, null, 2));
    fs.renameSync(`${file}.tmp`, file);
    this.changed();
  }

  start() {
    this.stop();
    const loop = async () => {
      await this.tick();
      this.timer = setTimeout(loop, this.config().pollSeconds * 1000);
    };
    this.timer = setTimeout(loop, 2000);
  }

  stop() {
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  /** What the settings window shows: each card with the name of the step it is on. */
  status() {
    this.load();
    const flows = new Map(this.config().flows.map((f) => [f.project, f]));
    const cards = Object.values(this.state.cards).map((c) => {
      const f = flows.get(c.project);
      return {
        number: c.number,
        title: c.title,
        url: c.url,
        help: !!c.help,
        note: c.note,
        project: c.project,
        step: (f && (c.help ? helpOf(f.flow) : nodeOf(f.flow, c.node))?.name) ?? "",
      };
    });
    return { lastTick: this.lastTick, lastError: this.lastError, cards };
  }

  async tick() {
    const config = this.config();
    const flows = runnable(config);
    if (this.busy || !flows.length) return;
    this.busy = true;
    const errors = [];
    try {
      this.load();
      // A card whose project has no flow any more is let go of, where it is.
      const kept = new Set(config.flows.map((f) => f.project));
      for (const card of Object.values(this.state.cards))
        if (!kept.has(card.project))
          this.forget(card, "its project has no flow any more, forgotten");
      // The cards of a paused flow stay where they are, and hold no room meanwhile.
      this.live = new Set(flows.map((f) => f.project));
      // Two projects may share a board: it is read once a pass.
      this.read = new Map();
      // What was read is older than what this pass does: a card let go of now is not taken again before the next one.
      this.gone = new Set();
      for (const f of flows) {
        // Everything below works one project: the settings, with its folder, its board and its flow in them.
        const c = { ...config, project: f.project, cwd: f.cwd, board: f.board, flow: f.flow };
        try {
          await this.work(c);
        } catch (e) {
          errors.push(`${f.project}: ${e.message}`);
          this.log(`${f.project}: ${e.message}`);
        }
      }
    } finally {
      this.lastError = errors.join(" · ") || undefined;
      this.lastTick = new Date().toISOString();
      this.busy = false;
      this.changed();
    }
  }

  /** One project, one pass: every card of it Sloth works moves a step, then new cards are taken while there is room. */
  async work(c) {
    if (!this.read.has(c.board.id)) this.read.set(c.board.id, await board.cards(c.board));
    const repo = repoOf(c.project);
    const cards = this.read.get(c.board.id).filter((x) => x.repo.toLowerCase() === repo);
    const byKey = new Map(cards.map((x) => [keyOf(x), x]));
    for (const card of Object.values(this.state.cards)) {
      if (card.project !== c.project) continue;
      try {
        await this.advance(card, byKey.get(card.key), c);
      } catch (e) {
        this.log(`${card.key}: ${e.message}`);
      }
    }
    const steps = c.flow.nodes.filter((n) => n.kind === "agent");
    // A card in the needs-help column that Sloth does not work waits for a person like the ones it does.
    const held = new Set([...Object.keys(this.state.cards), ...this.gone]);
    for (const item of cards) {
      if (item.column !== helpOf(c.flow).column.id || held.has(keyOf(item))) continue;
      if (!item.open || item.labels.includes(c.skipLabel)) continue;
      try {
        await this.adopt(item, c, steps);
      } catch (e) {
        this.log(`${keyOf(item)}: ${e.message}`);
      }
    }
    // Room is counted over all projects.
    const waiting = pick(cards, held, {
      startColumn: startOf(c.flow).column.id,
      stepColumns: steps.map((n) => n.column.id),
      skipLabel: c.skipLabel,
      free:
        c.maxActive -
        activeCount(Object.values(this.state.cards).filter((card) => this.live.has(card.project))),
    });
    for (const item of waiting)
      await this.begin(
        item,
        c,
        steps.find((n) => n.column.id === item.column),
      );
  }

  forget(card, why) {
    this.log(`${card.key}: ${why}`);
    delete this.state.cards[card.key];
    this.gone?.add(card.key);
    this.save();
  }

  /** One tracked card, one step. `item` is the card as the board has it now. */
  async advance(card, item, c) {
    const flow = c.flow;
    const node = nodeOf(flow, card.node);
    const ours = new Set(
      flow.nodes.filter((n) => n.kind === "agent" || n.kind === "help").map((n) => n.column.id),
    );
    // Off Sloth's columns — back to the start to begin again, or away for good — or its step left the flow.
    if (
      !node ||
      node.kind !== "agent" ||
      !item ||
      !item.open ||
      item.labels.includes(c.skipLabel) ||
      !ours.has(item.column)
    ) {
      this.forget(card, "no longer Sloth's, forgotten");
      return;
    }
    card.itemId = item.itemId;
    if (card.help) return this.waitForPerson(card, item, node, c);

    const session = card.threads[node.id];
    const thread = await this.t3().show(session);
    const step = next(card, thread, flow);
    if (step.do === "wait") {
      card.misses = step.missed ? (card.misses ?? 0) + 1 : 0;
      return;
    }
    card.misses = 0;
    if (thread && !step.pending) card.seen[node.id] = thread.latestRunId;

    if (step.do === "ask") {
      await this.help(card, c, step.question, "question");
    } else if (step.do === "help") {
      await this.help(card, c, step.reason, step.pending ? "pending" : "stuck");
    } else if (step.do === "go") {
      if (step.pr) card.pr = step.pr;
      const to = nodeOf(flow, step.to);
      if (to.kind === "end") {
        await board.move(c.board, card.itemId, to.column);
        this.forget(card, `${node.name}: ${step.on} → ${to.name}`);
        return;
      }
      this.log(`${card.key}: ${node.name}: ${step.on} → ${to.name}`);
      await this.enter(card, to, c, { from: node, body: step.body });
    }
    this.save();
  }

  /**
   * Puts a card on an agent step: its column, and its session there — a new one, or the one it had, told
   * why the card is back: what the step it `came` from said, or what people `answers`ed on the issue.
   */
  async enter(card, node, c, came, answers = []) {
    const visits = (card.visits[node.id] ?? 0) + 1;
    if (visits > c.maxVisits) {
      await this.help(
        card,
        c,
        `It came to “${node.name}” ${c.maxVisits} times and is still not through.`,
        "stuck",
      );
      return;
    }
    await board.move(c.board, card.itemId, node.column);
    card.visits[node.id] = visits;
    card.node = node.id;
    const session = card.threads[node.id];
    if (session) {
      await this.say(
        card,
        session,
        came
          ? prompts.back(c.flow, node, came.from, came.body)
          : answers.length
            ? prompts.answered(c.flow, node, answers)
            : prompts.resumed(c.flow, node),
      );
      return;
    }
    const base = await this.base(c);
    const start = (model) =>
      this.t3().startThread({
        project: c.cwd,
        message: prompts.first(c.flow, node, card, answers),
        title: `#${card.number} ${node.name}: ${card.title}`.slice(0, 80),
        ...model,
        base: node.worktree ? base : undefined,
        branch: `sloth/${card.number}-${Date.now().toString(36).slice(-5)}`,
      });
    // A step that names no model runs on the project's own; a project that has none set, on Sloth's default.
    card.threads[node.id] = node.model
      ? await start({
          provider: node.provider || c.provider,
          model: node.model,
          options: node.options,
        })
      : await start({}).catch(() => start({ provider: c.provider, model: c.model }));
    card.seen[node.id] = null;
    card.sentAt = new Date().toISOString();
  }

  async say(card, thread, message) {
    await this.t3().send(thread, message);
    card.sentAt = new Date().toISOString();
  }

  /** Hands a card to a person: a comment saying why, and the card in the needs-help column. */
  async help(card, c, reason, kind) {
    const at = helpOf(c.flow);
    card.help = kind;
    card.note = reason;
    card.askedAt = new Date().toISOString();
    const how =
      kind === "pending"
        ? "Answer it there and Sloth carries on."
        : `Reply here, or move the card back to ${nodeOf(c.flow, card.node).column.name}, and Sloth carries on.`;
    await board.comment(
      card.repo,
      card.number,
      `${kind === "question" ? "I need an answer to go on." : "I need help with this card."}\n\n${reason}\n\n${how}\n\n${board.stepMark(card.node)}`,
    );
    await board.move(c.board, card.itemId, at.column);
    this.log(`${card.key}: → ${at.name} (${reason.split("\n")[0].slice(0, 120)})`);
  }

  /**
   * A card waiting for a person: it goes on when someone answers on the issue or in the session, or moves
   * the card to a step's column — in the session it had there, or a new one when it had none.
   */
  async waitForPerson(card, item, node, c) {
    const session = card.threads[node.id];
    // The step whose column a person moved it to, if any.
    const put = c.flow.nodes.find((n) => n.kind === "agent" && n.column.id === item.column);
    const to = put ?? node;
    let answers = [];
    if (card.help === "pending" && session && to === node) {
      // Answered in the session itself: there is nothing to tell it.
      const thread = put ? undefined : await this.t3().show(session);
      if (!put && (!thread || thread.pendingRequestCount > 0)) return;
      if (!put) await board.move(c.board, card.itemId, node.column);
      card.help = undefined;
      card.note = undefined;
      card.visits = { [node.id]: 1 };
      this.log(`${card.key}: answered → ${node.name}`);
      this.save();
      return;
    }
    if (card.help !== "pending")
      answers = await board.answers(card.repo, card.number, card.askedAt);
    if (!answers.length && !put) return;
    card.help = undefined;
    card.note = undefined;
    card.visits = {};
    await this.start(card, to, c, `${answers.length ? "answered" : "moved"} → ${to.name}`, answers);
  }

  /** A card as Sloth keeps it, on the step `node`. */
  card(item, c, node) {
    return {
      key: keyOf(item),
      project: c.project,
      repo: item.repo,
      number: item.number,
      title: item.title,
      url: item.url,
      itemId: item.itemId,
      node: node.id,
      threads: {},
      seen: {},
      visits: {},
      startedAt: new Date().toISOString(),
    };
  }

  /**
   * Takes a card Sloth does not work yet: from the start column onto the first step of the flow, or, when a
   * person put it in a step's own column, onto that `step` — with the pull request its issue already has.
   */
  async begin(item, c, step) {
    const card = this.card(item, c, step ?? this.first(c.flow));
    if (step) card.pr = await board.pullRequest(item.repo, item.number).catch(() => undefined);
    this.state.cards[card.key] = card;
    await this.start(
      card,
      nodeOf(c.flow, card.node),
      c,
      `started → ${nodeOf(c.flow, card.node).name}`,
    );
  }

  /**
   * Takes a card found in the needs-help column: it waits there for an answer to what Sloth last wrote on
   * its issue, on the step that comment names — the first step when it names none.
   */
  async adopt(item, c, steps) {
    const asked = await board.asked(item.repo, item.number);
    const card = this.card(item, c, steps.find((n) => n.id === asked?.step) ?? this.first(c.flow));
    card.pr = await board.pullRequest(item.repo, item.number).catch(() => undefined);
    card.help = "question";
    card.askedAt = asked?.at ?? card.startedAt;
    this.state.cards[card.key] = card;
    this.log(`${card.key}: found in ${helpOf(c.flow).name}, waiting for a person`);
    this.save();
  }

  first(flow) {
    return nodeOf(flow, flow.edges.find((e) => e.from === startOf(flow).id).to);
  }

  /** Enters a step on a person's word rather than a session's; a session that cannot start is a person's to look at. */
  async start(card, node, c, said, answers) {
    try {
      await this.enter(card, node, c, undefined, answers);
      if (!card.help) this.log(`${card.key}: ${said}`);
    } catch (e) {
      this.log(`${card.key}: ${e.message}`);
      card.node = node.id;
      await this.help(card, c, `I could not start: ${e.message}`, "stuck").catch((x) =>
        this.log(`${card.key}: ${x.message}`),
      );
    }
    this.save();
  }

  /** The branch a project's work starts from: its repository's default, as fresh as the remote has it. */
  async base(c) {
    const env = cleanEnv(board.ghEnv());
    await run("git", ["-C", c.cwd, "fetch", "origin", "--prune"], { timeout: 5 * 60_000, env });
    const head = await run(
      "git",
      ["-C", c.cwd, "symbolic-ref", "--short", "refs/remotes/origin/HEAD"],
      { env },
    );
    return head.ok && head.out ? head.out : "origin/main";
  }
}
