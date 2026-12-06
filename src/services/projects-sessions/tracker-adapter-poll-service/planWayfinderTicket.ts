// @harness-uid u_wlip653voz
import type { TrackerAdapterSource } from '../../../repositories/projects-sessions/TrackerAdapterRepository.types';
import {
	ladderFrom,
	parseTrackerModelSpec
} from '../../../utils/agents-providers/parseTrackerModelSpec';
import type {
	TrackerWayfinderMap,
	TrackerWayfinderPlan,
	TrackerWayfinderTicket
} from './readWayfinderIntake.types';

const afkTypes = ['research', 'task'];
const hitlTypes = ['grilling', 'prototype'];
const uiLabels = new Set(['ui', 'frontend', 'design', 'screen', 'screens', 'page', 'pages']);
const pauseLine = /^\s*(?:[-*]\s+)?\*\*Pause(?::\*\*|\*\*:)/im;
const modelLine = /^\s*(?:[-*]\s+)?\*\*Model(?::\*\*|\*\*:)\s*`?([a-z0-9][a-z0-9.:-]*[a-z0-9])`?/im;
const chainLine = /^\s*(?:[-*]\s+)?(?:\*\*)?Chain(?::\*\*|\*\*:|:)\s*`?([^`\n]+?)`?\s*$/im;
const heldMarker =
	/\bbuild\s+via\s+harness\s+commands\b|^\s*(?:[-*]\s+)?(?:\*\*)?(?:Hold|Held)(?::\*\*|\*\*:|:)/im;
const uiBuildPattern =
	/\b(?:build|create|implement|add|design|redesign|scaffold)\b[^.\n]{0,60}\b(?:app\s+)?(?:pages?|screens?|views?|ui|user\s+interface|svelte\s+(?:page|screen|view|component)s?|modals?|dialogs?)\b|\b(?:app\s+(?:pages?|screens?|ui)|pages?\/screens?\/ui)\b/i;

/** The frontier is every open, unassigned ticket with no open blocker. Unknown blocking waits. */
export function isWayfinderFrontier(ticket: TrackerWayfinderTicket): boolean {
	return (
		ticket.state === 'open' &&
		ticket.assignees.length === 0 &&
		ticket.issue_dependencies_summary?.blocked_by === 0 &&
		!labelNames(ticket).includes('wayfinder:map')
	);
}

export function planWayfinderTicket(
	source: Pick<TrackerAdapterSource, 'project' | 'target'>,
	map: TrackerWayfinderMap,
	ticket: TrackerWayfinderTicket
): TrackerWayfinderPlan {
	const notes = sectionBody(map.body ?? '', 'Notes');
	const model = wayfinderModel(notes);
	if (pauseLine.test(notes))
		return { route: 'held', reason: 'the map Notes hold a Pause line', model };
	const human = humanReason(ticket);
	if (human) return { route: 'chief', reason: human.reason, model, grilling: human.grilling };
	const uiHold = uiHoldReason(source, ticket);
	if (uiHold) return { route: 'held', reason: uiHold, model };
	return {
		route: 'launch',
		model,
		chain: wayfinderChain(ticket),
		whereToLook: wayfinderWhereToLook(ticket)
	};
}

export function wayfinderChain(ticket: TrackerWayfinderTicket): string | undefined {
	const raw = chainLine.exec(ticket.body ?? '')?.[1]?.trim();
	if (raw) return raw;
	return undefined;
}

export function wayfinderWhereToLook(ticket: TrackerWayfinderTicket): string | undefined {
	const body = ticket.body ?? '';
	const heading = sectionBody(body, 'Where to look').trim();
	if (heading) return heading;
	const inline = /^\s*(?:[-*]\s+)?(?:\*\*)?Where to look(?::\*\*|\*\*:|:)\s*(.+)$/im.exec(body);
	const text = inline?.[1]?.trim();
	if (text) return text;
	return undefined;
}

function humanReason(
	ticket: TrackerWayfinderTicket
): { reason: string; grilling?: boolean } | null {
	const types = wayfinderTypes(ticket);
	const human = types.find((type) => hitlTypes.includes(type));
	if (human)
		return {
			reason: `a ${human} ticket resolves only with a human`,
			...(human === 'grilling' && { grilling: true })
		};
	if (!types.some((type) => afkTypes.includes(type)))
		return { reason: 'it has no known Wayfinder type' };
	if (/\bHITL\b/.test(ticket.body ?? '')) return { reason: 'its body marks it HITL' };
	return null;
}

function uiHoldReason(
	source: Pick<TrackerAdapterSource, 'project' | 'target'>,
	ticket: TrackerWayfinderTicket
): string | undefined {
	const labels = labelNames(ticket);
	if (
		labels.includes('held') ||
		labels.includes('wayfinder:held') ||
		heldMarker.test(ticket.body ?? '')
	)
		return 'held for build via harness commands';
	if (isBuildFlexity(source)) return undefined;
	const hasUiLabel = labels.some((name) => uiLabels.has(name.replace(/^wayfinder:/, '')));
	if (hasUiLabel || uiBuildPattern.test(`${ticket.title}\n${ticket.body ?? ''}`))
		return 'app UI/screen ticket waits for harness design/plan/build';
	return undefined;
}

function isBuildFlexity(source: Pick<TrackerAdapterSource, 'project' | 'target'>): boolean {
	return /buildflexity/i.test(source.project) || /\/buildflexity$/i.test(source.target);
}

function wayfinderTypes(ticket: TrackerWayfinderTicket): string[] {
	return labelNames(ticket)
		.filter((name) => name.startsWith('wayfinder:'))
		.map((name) => name.slice('wayfinder:'.length));
}

function labelNames(ticket: TrackerWayfinderTicket): string[] {
	return ticket.labels.map(({ name }) => name.toLowerCase());
}

function sectionBody(body: string, heading: string): string {
	const start = new RegExp(`^#{2,3}\\s+${heading}\\s*$`, 'im').exec(body);
	if (!start) return '';
	const rest = body.slice(start.index + start[0].length);
	return rest.split(/^#{1,3}\s/m)[0] ?? '';
}

/** A `**Model:**` line in the map Notes pins the model; an unknown name is ignored. */
function wayfinderModel(notes: string): string | undefined {
	const spec = modelLine.exec(notes)?.[1];
	if (!spec) return undefined;
	try {
		parseTrackerModelSpec(spec, ladderFrom());
		return spec;
	} catch {
		return undefined;
	}
}
