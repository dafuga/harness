// @harness-uid u_wlip653voz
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
const pauseLine = /^\s*(?:[-*]\s+)?\*\*Pause(?::\*\*|\*\*:)/im;
const modelLine = /^\s*(?:[-*]\s+)?\*\*Model(?::\*\*|\*\*:)\s*`?([a-z0-9][a-z0-9.:-]*[a-z0-9])`?/im;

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
	map: TrackerWayfinderMap,
	ticket: TrackerWayfinderTicket
): TrackerWayfinderPlan {
	const notes = mapNotes(map.body ?? '');
	const model = wayfinderModel(notes);
	if (pauseLine.test(notes))
		return { route: 'held', reason: 'the map Notes hold a Pause line', model };
	const reason = humanReason(ticket);
	return reason ? { route: 'chief', reason, model } : { route: 'launch', model };
}

function humanReason(ticket: TrackerWayfinderTicket): string | undefined {
	const types = labelNames(ticket)
		.filter((name) => name.startsWith('wayfinder:'))
		.map((name) => name.slice('wayfinder:'.length));
	const human = types.find((type) => hitlTypes.includes(type));
	if (human) return `a ${human} ticket resolves only with a human`;
	if (!types.some((type) => afkTypes.includes(type))) return 'it has no known Wayfinder type';
	if (/\bHITL\b/.test(ticket.body ?? '')) return 'its body marks it HITL';
	return undefined;
}

function labelNames(ticket: TrackerWayfinderTicket): string[] {
	return ticket.labels.map(({ name }) => name.toLowerCase());
}

function mapNotes(body: string): string {
	const start = /^##\s+Notes\s*$/im.exec(body);
	if (!start) return '';
	const rest = body.slice(start.index + start[0].length);
	return rest.split(/^##\s/m)[0] ?? '';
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
