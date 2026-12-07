// @harness-uid u_bl6xl2h4a3
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import { floorReasons } from '../../../utils/agents-providers/classifyTrackerTask';
import { trackerSecretSafetyRule } from './trackerSecretSafetyRule';

/** Format a self-contained brief for a Claude Code cloud session without local tracker CLI access. */
export function formatTrackerCloudBrief(
	item: TrackerItem,
	{ launch }: { launch?: string } = {}
): string {
	const id = item.id.slice(0, 6);
	const risks = floorReasons(item);
	return [
		trackerSecretSafetyRule,
		'',
		`# ${item.title}`,
		'',
		`Tracker item ${id} (full ID ${item.id}).`,
		launch,
		risks.length > 0 &&
			`Handle with care: ${risks.join(', ')}. Double-check changes and keep credentials out of output.`,
		item.adapter_instructions && `## Source instructions\n\n${item.adapter_instructions}`,
		item.notes && `## Task\n\n${item.notes.slice(0, 32000)}`,
		'',
		'## Cloud reporting',
		'This session runs in Claude Code cloud with no access to the local `tracker` CLI.',
		'Work in a branch, run the relevant tests/checks, and open a PR if code changes are needed.',
		'End your final response with these exact lines so the Tracker records the outcome:',
		'TRACKER_STATUS: done | blocked | failed | alert',
		'TRACKER_SUMMARY: <one concise line summarizing changes, PR link, and tests run>',
		'If blocked or raising an alert, also include `TRACKER_REASON: <why>` or `TRACKER_ALERT: <message>`.',
		'If you post a report comment on the linked GitHub issue, include those same TRACKER_* lines.'
	]
		.filter((line): line is string => Boolean(line))
		.join('\n');
}
