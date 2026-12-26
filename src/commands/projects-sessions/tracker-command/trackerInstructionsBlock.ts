// @harness-uid u_r7qgepnoax
import type { TrackerInstructionsRepair } from './runTrackerInstructions.types';

const start = '<!-- tracker:start -->';
const end = '<!-- tracker:end -->';
const placeholder = '\u0000TRACKER_BLOCK\u0000';

/** Canonical Tracker section kept equal to `~/.claude/CLAUDE.md`'s `## Tracker` section. */
export const trackerInstructionsSection = `## Tracker
Work is tracked with the \`tracker\` CLI (\`~/.local/bin/tracker\`; \`tracker help\`). Details: the \`tracker\` skill.
- **Start:** \`tracker start <id>\`; no id yet: \`tracker add "<task>" --owner "<session name>" --agent <project>\`. Set an ETA with \`tracker update <id> --due <ISO time>\`.
- **Milestones:** \`tracker note <id> "..."\`. **Finished:** \`tracker done <id> --note "<result, PR, tests, deploy and rollback IDs>"\`, then stop.
- **Stopping early:** \`tracker note <id> "stopped: <why>; resume from: <branch, files, next step>"\`.
- **Questions:** everything goes to Chief of Staff first: \`tracker alert <id> "<question>"\` (\`--peer\` for another session). Only for a decision that is Daniel's: \`tracker flag <id> "<question>" --option "<label>=<what happens>" ... --recommend <n>\` (2 to 4 options, plain English; add \`--confirm deploy|money|secret\` when it applies). Use the \`asking-daniel\` skill. Chief of Staff releases it.
- **Waiting on another item:** \`tracker block <id> "waiting on <item-id>" --on <item-id> --recheck <ISO time>\`. Not for short waits or planned holds.
- **Before raising something new:** \`tracker check "<topic>"\`. If Daniel ignored it, leave it.
- **Handing a task to a new session:** \`tracker launch <id>\`. Only Chief of Staff starts sessions by hand.
- Never put secrets in tracker text. Never start a second tracker service. If \`tracker status\` fails, check that computer's service manager. Before promoting a replacement hub, verify the old one is stopped and cannot restart as hub, and preserve its database and spoke queues.`;

/** The instructions every agent on a Tracker computer reads. Name only native commands here. */
export const trackerInstructionsBlock = `${start}\n${trackerInstructionsSection}\n${end}`;

/**
 * Leave exactly one canonical block in the text. A marker without its partner is removed as a
 * single line and the block takes its place. Text outside complete blocks is never removed.
 */
export function repairTrackerInstructions(source: string): TrackerInstructionsRepair {
	const original = source.replace(/\r\n/g, '\n');
	const blocks =
		/<!-- tracker:start -->(?:(?!<!-- tracker:start -->)[\s\S])*?<!-- tracker:end -->/g;
	let found = 0;
	const replaced = original.replace(blocks, () => (found++ === 0 ? placeholder : ''));
	const stray = removeStrayMarkers(replaced);
	const notes = [...(found > 1 ? [`collapsed ${found} blocks into one`] : []), ...stray.notes];
	if (!found && stray.startAt === undefined)
		notes.push(original.trim() ? 'added the block at the end' : 'created the block');
	const text = insertBlock(found ? stray.text : placeBlock(stray.text, stray.startAt));
	return { text, changed: text !== source, notes };
}

function removeStrayMarkers(text: string) {
	const notes: string[] = [];
	let startAt: number | undefined;
	const lines = text.split('\n').filter((line, index) => {
		const marker = line.trim();
		if (marker !== start && marker !== end) return true;
		const [kind, partner] = marker === start ? ['start', 'end'] : ['end', 'start'];
		notes.push(`removed a stray ${kind} marker with no ${partner} marker`);
		if (kind === 'start') startAt ??= index;
		return false;
	});
	return { text: lines.join('\n'), startAt, notes };
}

function placeBlock(text: string, startAt: number | undefined): string {
	if (startAt === undefined) return [text.trimEnd(), placeholder].filter(Boolean).join('\n\n');
	const lines = text.split('\n');
	lines.splice(startAt, 0, placeholder);
	return lines.join('\n');
}

/** One blank line separates the block from the text around it. */
function insertBlock(text: string): string {
	const [before, after = ''] = text.split(placeholder);
	const parts = [before.replace(/\n+$/, ''), trackerInstructionsBlock, after.replace(/^\n+/, '')];
	const joined = parts.filter(Boolean).join('\n\n');
	return joined.endsWith('\n') ? joined : `${joined}\n`;
}
