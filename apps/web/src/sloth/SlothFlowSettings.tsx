import { useEffect, useRef } from "react";

import { useEnvironmentProviders, usePrimaryEnvironmentId } from "../state/environments";
import { mountFlowSection } from "./flowSection.js";
import "./sloth.css";

interface Member {
  readonly environmentId: string;
  readonly workspaceRoot: string;
}

/**
 * The Flow section of a project's settings page: Sloth's own part of it, kept in `flowSection.js` so that
 * the page itself gains one line. It is there only in the desktop app, where Sloth's watcher runs.
 */
export function SlothFlowSettings({
  group,
}: {
  group: { readonly projectKey: string; readonly memberProjects: ReadonlyArray<Member> };
}) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<ReturnType<typeof mountFlowSection> | null>(null);
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const providersByEnvironment = useEnvironmentProviders();
  // Sloth works a project where the app itself runs: in its folder on this computer.
  const cwd = group.memberProjects.find(
    (member) => member.environmentId === primaryEnvironmentId,
  )?.workspaceRoot;
  const providers = primaryEnvironmentId
    ? providersByEnvironment.get(primaryEnvironmentId)
    : undefined;

  useEffect(() => {
    if (!window.sloth || !host.current) return;
    const mounted = mountFlowSection(host.current, { project: group.projectKey, cwd });
    view.current = mounted;
    return () => {
      view.current = null;
      mounted.destroy();
    };
  }, [group.projectKey, cwd]);

  useEffect(() => {
    view.current?.models(providers ?? []);
  }, [providers, group.projectKey, cwd]);

  if (!window.sloth) return null;
  return <div ref={host} />;
}
