import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, test, vi } from "vite-plus/test";

vi.mock("./board.js", () => ({
  cards: vi.fn(),
  move: vi.fn(async () => undefined),
  comment: vi.fn(async () => true),
  answers: vi.fn(async () => []),
  asked: vi.fn(async () => undefined),
  pullRequest: vi.fn(async () => "https://github.com/a/b/pull/9"),
  stepMark: (step) => `<!-- sloth-step: ${step} -->`,
  ghEnv: () => ({}),
}));
vi.mock("./exec.js", () => ({
  cleanEnv: (env) => env,
  run: vi.fn(async () => ({ ok: true, out: "origin/main", err: "" })),
}));

const board = await import("./board.js");
const { normalize } = await import("./config.js");
const { defaultFlow } = await import("./flow.js");
const { Watcher } = await import("./watcher.js");

const TODO = "1";
const REVIEW = "4";
const HELP = "3";
const DONE = "5";
const config = normalize({
  flows: [
    {
      project: "github.com/a/b",
      cwd: "/work/b",
      board: { id: "B", fieldId: "F" },
      flow: defaultFlow([
        { id: TODO, name: "Todo" },
        { id: "2", name: "In progress" },
        { id: HELP, name: "Sloth needs help" },
        { id: REVIEW, name: "Code Review" },
        { id: DONE, name: "Completed" },
      ]),
    },
  ],
});
const item = (number, column, extra = {}) => ({
  itemId: `I${number}`,
  repo: "a/b",
  number,
  title: `T${number}`,
  url: `u${number}`,
  open: true,
  column,
  labels: [],
  ...extra,
});

let started;
let sent;
let threads;
let lines;
function watcher() {
  const t3 = {
    startThread: async (o) => {
      started.push(o);
      return `t${started.length}`;
    },
    send: async (thread, message) => void sent.push({ thread, message }),
    show: async (thread) => threads[thread],
  };
  return new Watcher({
    config: () => config,
    stateFile: path.join(fs.mkdtempSync(path.join(os.tmpdir(), "sloth-")), "state.json"),
    t3: () => t3,
    log: (line) => lines.push(line),
  });
}

beforeEach(() => {
  started = [];
  sent = [];
  threads = {};
  lines = [];
  vi.clearAllMocks();
  board.asked.mockResolvedValue(undefined);
  board.answers.mockResolvedValue([]);
});

test("a card a person put in a step's column gets a new session on that step, with its pull request", async () => {
  board.cards.mockResolvedValue([
    item(7, REVIEW),
    item(8, REVIEW, { labels: ["Sloth: skip"] }),
    item(9, DONE),
  ]);
  const w = watcher();
  await w.tick();
  assert.equal(started.length, 1);
  assert.match(started[0].title, /^#7 Code Review/);
  assert.match(started[0].message, /Pull request: https:\/\/github\.com\/a\/b\/pull\/9/);
  assert.equal(started[0].base, undefined);
  assert.equal(w.state.cards["a/b#7"].node, "review");
  assert.deepEqual(Object.keys(w.state.cards), ["a/b#7"]);
});

test("a card that just went to the end is not taken again from what was read before", async () => {
  board.cards.mockResolvedValue([item(7, REVIEW)]);
  const w = watcher();
  await w.tick();
  threads.t1 = {
    status: "completed",
    latestRunId: "r1",
    activeRunId: null,
    pendingRequestCount: 0,
    reply: "Fine.\nRESULT: pass",
    replyRunId: "r1",
  };
  await w.tick();
  assert.deepEqual(board.move.mock.calls.at(-1)[2], { id: DONE, name: "Completed" });
  assert.equal(started.length, 1);
  assert.deepEqual(w.state.cards, {});
});

test("a card found in the needs-help column goes on, in a new session, once someone answers", async () => {
  board.cards.mockResolvedValue([item(7, HELP)]);
  board.asked.mockResolvedValue({ at: "2026-01-01T00:00:00Z", step: "review" });
  const w = watcher();
  await w.tick();
  assert.equal(started.length, 0);
  assert.equal(w.state.cards["a/b#7"].help, "question");

  await w.tick();
  assert.equal(started.length, 0);

  board.answers.mockResolvedValue([{ author: "ann", body: "Yes, keep it." }]);
  await w.tick();
  assert.equal(board.answers.mock.calls.at(-1)[2], "2026-01-01T00:00:00Z");
  assert.equal(started.length, 1);
  assert.match(started[0].title, /^#7 Code Review/);
  assert.match(started[0].message, /@ann: Yes, keep it\./);
  assert.equal(w.state.cards["a/b#7"].help, undefined);
  assert.deepEqual(board.move.mock.calls.at(-1)[2], { id: REVIEW, name: "Code Review" });
});

test("an answer for a card whose session is still there goes to that session", async () => {
  board.cards.mockResolvedValue([item(7, REVIEW)]);
  const w = watcher();
  await w.tick();
  threads.t1 = {
    status: "completed",
    latestRunId: "r1",
    activeRunId: null,
    pendingRequestCount: 0,
    reply: "QUESTION: Which one?",
    replyRunId: "r1",
  };
  await w.tick();
  assert.equal(w.state.cards["a/b#7"].help, "question");
  assert.match(board.comment.mock.calls[0][2], /Which one\?[^]*<!-- sloth-step: review -->/);

  board.cards.mockResolvedValue([item(7, HELP)]);
  board.answers.mockResolvedValue([{ author: "ann", body: "The first." }]);
  await w.tick();
  assert.equal(started.length, 1);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].thread, "t1");
  assert.match(sent[0].message, /@ann: The first\./);
  assert.equal(w.state.cards["a/b#7"].help, undefined);
});

test("a waiting card a person moves to another step goes on there", async () => {
  board.cards.mockResolvedValue([item(7, HELP)]);
  const w = watcher();
  await w.tick();
  assert.equal(w.state.cards["a/b#7"].node, "work");

  board.cards.mockResolvedValue([item(7, REVIEW)]);
  await w.tick();
  assert.equal(started.length, 1);
  assert.match(started[0].title, /^#7 Code Review/);
  assert.equal(w.state.cards["a/b#7"].node, "review");
});

test("starting the watcher runs a pass, and stopping it ends the passes", async () => {
  vi.useFakeTimers();
  try {
    board.cards.mockResolvedValue([]);
    const w = watcher();
    w.start();
    await vi.advanceTimersByTimeAsync(3000);
    assert.equal(board.cards.mock.calls.length, 1);
    assert.ok(w.lastTick);
    await vi.advanceTimersByTimeAsync(config.pollSeconds * 1000);
    assert.equal(board.cards.mock.calls.length, 2);
    w.stop();
    await vi.advanceTimersByTimeAsync(config.pollSeconds * 3000);
    assert.equal(board.cards.mock.calls.length, 2);
  } finally {
    vi.useRealTimers();
  }
});
