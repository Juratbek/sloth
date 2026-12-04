/** Puts a project's Flow section into `host`; see `flowSection.js`. */
export function mountFlowSection(
  host: HTMLElement,
  input: { readonly project: string; readonly cwd: string | undefined },
): { models(providers: ReadonlyArray<unknown>): void; destroy(): void };
