import { createFileRoute } from "@tanstack/react-router";
import { SlothLimitsSettingsPanel } from "../sloth/SlothLimitsSettings";

export const Route = createFileRoute("/_chat/settings/limits")({
  component: SlothLimitsSettingsPanel,
});
