/**
 * Sloth: this fork carries its own name. T3 Code's name is replaced where the app's text is built, so the
 * source — and every string in it — stays as upstream wrote it and merges cleanly.
 *
 * Text that must keep the name, such as the line saying what Sloth is a fork of, writes it as `T3 Code`.
 */
const THEIRS = "T3 Code";
const OURS = "Sloth";

export const slothNamePlugin = () => ({
  name: "sloth:name",
  enforce: "pre" as const,
  transform(code: string, id: string) {
    const file = id.split("?")[0] ?? id;
    if (file.includes("node_modules") || !/\.(tsx?|jsx?|json)$/.test(file)) return null;
    if (!code.includes(THEIRS)) return null;
    return { code: code.replaceAll(THEIRS, OURS), map: null };
  },
});
