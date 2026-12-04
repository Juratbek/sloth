import fs from "node:fs";
import path from "node:path";
import { BrowserWindow, app, ipcMain, shell } from "electron";
import * as board from "./engine/board.js";
import { load, runnable, save } from "./engine/config.js";
import { cleanFlow, defaultFlow, flowProblem } from "./engine/flow.js";
import { T3 } from "./engine/t3.js";
import { Watcher } from "./engine/watcher.js";

/**
 * What Sloth adds to the app behind its windows: the watcher that works each project's board along the
 * project's flow, and the answers to what Sloth's settings ask (`apps/web/src/sloth`). It lives beside
 * the app's own code and touches none of it: `DesktopApp.ts` starts it once the bundled server is up.
 *
 * @param {{ file: string, entry: string, home: string, dir: string }} o the app's executable, the bundled
 * `t3` command it runs, the app's data folder, and the folder Sloth keeps its own settings and state in.
 */
export function startSloth(o) {
  const configFile = path.join(o.dir, "sloth.json");
  const logFile = path.join(o.dir, "sloth.log");
  let config = load(configFile);

  const log = (line) => {
    try {
      fs.mkdirSync(o.dir, { recursive: true });
      fs.appendFileSync(
        logFile,
        `${new Date().toISOString().slice(0, 19).replace("T", " ")}  ${line}\n`,
      );
    } catch {
      /* a log that cannot be written must not stop the work */
    }
  };
  const changed = () => {
    for (const w of BrowserWindow.getAllWindows())
      if (!w.isDestroyed()) w.webContents.send("sloth:changed");
  };
  const t3 = new T3({ file: o.file, entry: o.entry, home: o.home, env: board.ghEnv() });
  const watcher = new Watcher({
    config: () => config,
    stateFile: path.join(o.dir, "sloth-state.json"),
    t3: () => t3,
    log,
    changed,
  });
  const nameOf = (f) => f.project.split("/").pop();

  /** Saves settings, and makes what runs match them. */
  const apply = (next) => {
    config = save(configFile, next);
    if (runnable(config).length) watcher.start();
    else watcher.stop();
    changed();
    return { config };
  };

  const handlers = {
    config: () => config,
    status: () => ({
      ...watcher.status(),
      flows: config.flows.map((f) => ({
        project: f.project,
        name: nameOf(f),
        board: f.board.title,
        paused: f.paused,
        problem: flowProblem(f.flow) ?? null,
      })),
    }),
    boards: () => board.projects(),
    /** A board's columns, and the usual flow laid out on them — what the editor starts from. */
    columns: async (id) => {
      const field = await board.statusField(id);
      return field ? { ...field, flow: defaultFlow(field.options) } : null;
    },
    check: (flow) => flowProblem(cleanFlow(flow)) ?? null,
    /** Gives a project its flow, or changes it. A new flow starts paused: nothing moves until it is resumed. */
    setFlow: (project, input) => {
      const old = config.flows.find((f) => f.project === project);
      const next = {
        project,
        cwd: input?.cwd || old?.cwd,
        board: input?.board,
        flow: input?.flow,
        paused: old ? old.paused : true,
      };
      return apply({
        ...config,
        flows: old ? config.flows.map((f) => (f === old ? next : f)) : [...config.flows, next],
      });
    },
    removeFlow: (project) =>
      apply({ ...config, flows: config.flows.filter((f) => f.project !== project) }),
    pause: (project, paused) => {
      const f = config.flows.find((x) => x.project === project);
      if (!f || f.paused === !!paused) return { config };
      log(`${nameOf(f)}: ${paused ? "paused" : "resumed"}`);
      return apply({
        ...config,
        flows: config.flows.map((x) => (x === f ? { ...f, paused: !!paused } : x)),
      });
    },
    openBoard: (project) => {
      const url = config.flows.find((f) => f.project === project)?.board.url;
      if (url) shell.openExternal(url);
    },
    /** The settings that are not flows. */
    save: (input) => apply({ ...config, ...input, flows: config.flows }),
  };
  // Only the app's own windows ask: a page shown inside one of them has no say.
  for (const [name, fn] of Object.entries(handlers))
    ipcMain.handle(`sloth:${name}`, (e, ...args) =>
      e.sender.getType() === "window" ? fn(...args) : undefined,
    );

  app.on("before-quit", () => watcher.stop());
  if (runnable(config).length) watcher.start();
}
