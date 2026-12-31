// The switch on /usage-statistics that turns counting off or on for this browser. The answer is kept
// by lib/usage/choice.ts, and the words are the shared ones (lib/usage/notice.ts).
import { useState, useSyncExternalStore } from "react";

import { announce } from "~/lib/live-announcer";
import { buttonClass } from "~/lib/ui";
import { onUsageChoice, setUsageChoice, usageChoice } from "~/lib/usage/choice";
import { USAGE_SWITCH, USAGE_SWITCH_FAILED, USAGE_WITHOUT_SCRIPT } from "~/lib/usage/notice";

export function UsageSwitch() {
  // Null until the page is running: the server can't know what this browser chose.
  const choice = useSyncExternalStore(onUsageChoice, usageChoice, () => null);
  const [failed, setFailed] = useState(false);

  // The button's place is kept until then, so nothing moves when it appears.
  if (!choice) {
    return (
      <div className="flex flex-col items-start gap-6">
        <p className="min-h-[1lh]">
          <noscript>{USAGE_WITHOUT_SCRIPT}</noscript>
        </p>
        <span className={`${buttonClass()} invisible`}>{USAGE_SWITCH.on.button}</span>
      </div>
    );
  }

  const { status, button } = USAGE_SWITCH[choice];
  const press = () => {
    const turnOn = choice === "off";
    const kept = setUsageChoice(turnOn);
    setFailed(!kept);
    announce(kept ? USAGE_SWITCH[usageChoice()].status : USAGE_SWITCH_FAILED);
  };
  return (
    <div className="flex flex-col items-start gap-6">
      <p>{failed ? USAGE_SWITCH_FAILED : status}</p>
      {button ? (
        <button
          type="button"
          className={buttonClass()}
          data-track="page.usage-switch"
          onClick={press}
        >
          {button}
        </button>
      ) : null}
    </div>
  );
}
