// @harness-uid u_66npioovyq
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import { classifyDesignTier } from '../../../utils/agents-providers/designTaskRoute';
import { trackerBriefNotes } from './trackerBriefNotes';
import { trackerContextLimits } from './trackerHandoffTarget';
import { trackerContextCheckpointPrefix } from './trackerWatchdogContext';

const designWorkflowRules = [
	'## Design kit (read this first)',
	'Use the checked-in kit at `designs/kit/`: `README.md` (one-page guide), `tokens.css` (light/dark tokens), `chrome.html` (shared page chrome), and `montage.ts` (contact-sheet builder). Do not search old attempts for tokens or chrome.',
	'',
	'## Design workflow (keep cost low)',
	'- **Fewer, fuller edits**: write each generator file once, render all artboards (`harness design render <canvas>`), inspect 2–3 contact-sheet montages (`bun designs/kit/montage.ts <canvas>`), then do one fix pass. Keep screenshot review—never skip inspecting renders.',
	'- **Fable core, cheaper variants**: on multi-part tasks, design the shared styles, one reference artboard per family, and the spec. Hand off extra states, phone/Mac sizes, and sibling cards to a child tracker item with `design-tier: variant` (routed to Sonnet medium).',
	'- **Deliver in one command**: when the design is ready, write your flag question/options/summary JSON to a file and run `harness design deliver <canvas> --item <id> --flag-file <path>` (renders, commits, pushes, opens PR, attaches canvas, lands, and flags). Do not run manual CI/land retry loops.',
	'- **Keep context small**: target <=80,000 active tokens; use grep/head/tail and small file ranges; never paste full logs or HTML dumps.'
].join('\n');

export function formatTrackerDesignBrief(
	item: TrackerItem,
	completion: string,
	{ recovery = false, launch }: { recovery?: boolean; launch?: string } = {}
): string {
	const id = item.id.slice(0, 6);
	const tier = classifyDesignTier(item);
	return [
		designWorkflowRules,
		'',
		`# ${item.title}`,
		'',
		`Tracker item ${id} (full ID ${item.id}). Design tier: ${tier}.`,
		launch,
		item.adapter_instructions && `## Source instructions\n\n${item.adapter_instructions}`,
		item.notes && `## Task\n\n${item.notes.slice(0, 16000)}`,
		...trackerBriefNotes(item, recovery),
		`Start by running \`tracker start ${id}\`.`,
		`At ${trackerContextLimits(item.context_limit).soft.toLocaleString('en-US')} active context tokens, run \`tracker note ${id}\` starting with "${trackerContextCheckpointPrefix}" (include worktree, branch, completed work, next step) and exit cleanly.`,
		'',
		completion
	]
		.filter((line): line is string => Boolean(line))
		.join('\n');
}
