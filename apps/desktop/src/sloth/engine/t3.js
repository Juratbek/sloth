import { cleanEnv, run } from "./exec.js";

/**
 * The app's own server, driven the way a person would from a terminal: through its bundled `t3` command.
 * Sessions are started, written to and read with it, so Sloth depends on nothing inside the server.
 */
export class T3 {
  /**
   * @param {{ file: string, entry: string, home: string, env?: object }} o `file` is the app's executable,
   * `entry` the bundled command it runs as Node, `home` the app's data folder.
   */
  constructor(o) {
    this.file = o.file;
    this.entry = o.entry;
    this.home = o.home;
    this.extraEnv = o.env ?? {};
  }

  env() {
    return cleanEnv({
      ...this.extraEnv,
      ELECTRON_RUN_AS_NODE: "1",
      T3CODE_DESKTOP_CLI_LAUNCHER: "1",
      T3CODE_HOME: this.home,
    });
  }

  /** One command. Free text goes in as `input`, never as an argument. */
  cmd(args, opts = {}) {
    return run(this.file, [this.entry, ...args], { timeout: 120_000, ...opts, env: this.env() });
  }

  /** Starts a thread and returns its id; the agent keeps working after this returns. `project` is the project's folder. */
  async startThread({ project, message, title, provider, model, options, base, branch }) {
    const args = ["thread", "start", project, "-", "--json", "--title", title];
    // With no model named, the project's own is used: "New threads → Model" in its settings.
    if (model)
      args.push(
        "--provider",
        provider,
        "--model",
        model,
        ...(options ?? []).flatMap((o) => ["--option", `${o.id}=${o.value}`]),
      );
    if (base) args.push("--worktree", base, "--branch", branch);
    const r = await this.cmd(args, { input: message, timeout: 300_000 });
    const id = parse(r.out)?.threadId;
    if (!id) throw new Error(`Could not start a session: ${r.err || r.out}`);
    return id;
  }

  async send(thread, message) {
    const r = await this.cmd(["thread", "send", thread, "-", "--json"], { input: message });
    if (!r.ok) throw new Error(`Could not message the session: ${r.err || r.out}`);
  }

  /** `{ status, latestRunId, activeRunId, pendingRequestCount, reply, error }` of a thread, or undefined when it cannot be read. */
  async show(thread) {
    const r = await this.cmd(["thread", "show", thread, "--messages", "6", "--json"]);
    const data = parse(r.out);
    if (!data?.thread) return undefined;
    const last = [...(data.messages ?? [])].reverse().find((m) => m.role === "assistant");
    return {
      status: data.thread.status,
      latestRunId: data.thread.latestRunId ?? null,
      activeRunId: data.thread.activeRunId ?? null,
      pendingRequestCount: data.thread.pendingRequestCount ?? 0,
      reply: last?.text ?? "",
      replyRunId: last?.runId ?? null,
      error: data.error ?? null,
    };
  }
}

/** The JSON a command printed; it may follow a log line or two. */
function parse(out) {
  const at = out.indexOf("{");
  if (at < 0) return undefined;
  try {
    return JSON.parse(out.slice(at));
  } catch {
    return undefined;
  }
}
