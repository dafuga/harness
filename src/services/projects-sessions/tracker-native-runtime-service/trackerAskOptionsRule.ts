// @harness-uid u_77k5lqnq26
// @harness-uid u_4sk0pt1rul
export const trackerQuestionRoutingRule = `Send tool or process questions to Chief of Staff first with \`tracker alert <id> "<question>"\`. For peer sessions, add \`--peer\`. Every draft ask goes to Chief of Staff first; Daniel only receives released decisions (held 22:00-08:00 Lisbon).
Use \`tracker flag\` only for Daniel decisions: write in plain English, say what you want to do and why in one sentence, and omit internal command/field names.`;

export const trackerAskOptionsRule = `## Asking Daniel

${trackerQuestionRoutingRule}

Draft 2 to 4 choices and one recommendation (labels <80 chars, no "other", no secrets):
\`tracker flag <id> "<the question>" --option "<label>=<what happens if chosen>" --option "<label>=<what happens>" --recommend <1-based number>\`
Add \`--confirm deploy|money|secret\` when choosing would deploy, spend money, or touch a secret. Attach specs with \`--spec <owner>/<repo>#<PR>:<path/to/spec.md>\`, docs with \`--doc <file.md>\`, or designs with \`--design <https url>\` (re-flag after edits).
Waiting on another item/computer/session is \`tracker block <id> "waiting on <item-id>" --on <item-id> --owner "<name>" --recheck <ISO time> --note "<PR, check, log, next action>"\`, not a flag (the structured wait lets Tracker verify the upstream run and recheck at the checkpoint; keep one-prerequisite reasons standalone). Scripts/monitors use \`tracker alert\`.`;
