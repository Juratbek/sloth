import { useEffect, useState } from "react";

import { Input } from "../components/ui/input";
import {
  SettingsPageContainer,
  SettingsRow,
  SettingsSection,
} from "../components/settings/settingsLayout";

const LIMITS = [
  {
    id: "maxActive",
    title: "Cards at once",
    hint: "How many cards agents work at the same time, over all projects. Cards waiting for a person do not count.",
    min: 1,
    max: 20,
  },
  {
    id: "maxVisits",
    title: "Rounds",
    hint: "How often a card may come to the same step — a review sending work back, say — before a person is asked.",
    min: 1,
    max: 20,
  },
  {
    id: "pollSeconds",
    title: "Check the boards every",
    hint: "Seconds between two looks at the boards and the sessions.",
    min: 15,
    max: 3600,
  },
] as const;

type Limits = Record<(typeof LIMITS)[number]["id"], number>;

/** Settings → Limits: how much Sloth does at once, and when it asks a person. They hold for every flow. */
export function SlothLimitsSettingsPanel() {
  const [limits, setLimits] = useState<Limits | null>(null);
  const [typed, setTyped] = useState<Partial<Record<keyof Limits, string>>>({});

  useEffect(() => {
    const sloth = window.sloth;
    if (!sloth) return;
    let alive = true;
    const read = () => void sloth.call("config").then((config) => alive && setLimits(config));
    read();
    const stop = sloth.onChange(read);
    return () => {
      alive = false;
      stop();
    };
  }, []);

  // What was typed is saved as what Sloth made of it: a number out of range comes back as the nearest allowed.
  const save = (id: keyof Limits) => {
    const value = typed[id];
    if (value === undefined) return;
    void window.sloth?.call("save", { [id]: value }).then(({ config }) => {
      setLimits(config);
      setTyped((current) => ({ ...current, [id]: undefined }));
    });
  };

  return (
    <SettingsPageContainer>
      <SettingsSection title="Limits" hideTitle>
        {window.sloth ? (
          LIMITS.map((limit) => (
            <SettingsRow
              key={limit.id}
              title={limit.title}
              description={limit.hint}
              control={
                <Input
                  type="number"
                  className="w-24"
                  aria-label={limit.title}
                  min={limit.min}
                  max={limit.max}
                  disabled={!limits}
                  value={typed[limit.id] ?? String(limits?.[limit.id] ?? "")}
                  onChange={(event) =>
                    setTyped((current) => ({ ...current, [limit.id]: event.target.value }))
                  }
                  onBlur={() => save(limit.id)}
                  onKeyDown={(event) => event.key === "Enter" && save(limit.id)}
                />
              }
            />
          ))
        ) : (
          <SettingsRow
            title="Limits"
            description="Sloth works the boards from the desktop app. Open its settings there."
          />
        )}
      </SettingsSection>
    </SettingsPageContainer>
  );
}
