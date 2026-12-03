import { copyText } from "@/lib/app/clipboard";
import { handoffContext, type HandoffInput, riskPrompt } from "@/lib/review/handoff";
import { getSettings } from "@/lib/settings";

/** An explanation's section, risk or whole change, put on the clipboard as a prompt for the user's agent CLI. */

export type Ask = Omit<HandoffInput, "language">;

const asPrompt = (context: string, prompt: string | null) =>
  `${context}\n\n${prompt ?? "My question follows. If none does, just say in one line that you're ready, and wait for it."}`;

/** What's asked: a risk's look into it, else left to the user. */
function handoff(a: Ask) {
  const risk = !!a.about && "risk" in a.about;
  return { context: handoffContext({ ...a, language: getSettings().reviewLanguage }), prompt: risk ? riskPrompt(a.checkedOut) : null };
}

export function copyAsPrompt(a: Ask) {
  const { context, prompt } = handoff(a);
  void copyText(asPrompt(context, prompt), "Review copied for the agent", "Paste it into the agent's terminal.");
}
