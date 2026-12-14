// @harness-uid u_dv4lnm54rz
import { z } from 'zod';
import type { TrackerItemValue } from './normalizeTrackerItemFields.types';
import { trackerItemError } from './trackerItemError';
import type { TrackerUrgentWorkstream, TrackerWorkstream } from './trackerWorkstream.types';

const action = z.string().trim().min(1).max(300);
const review = z.iso.datetime({ offset: true }).transform((date) => new Date(date).toISOString());
const workstream = z.strictObject({
	review_at: review,
	dependencies: z
		.array(
			z.strictObject({
				id: z.string().regex(/^[a-z0-9]{10}$/),
				action,
				optional: z.boolean().optional(),
				defer: z.strictObject({ reason: action, review_at: review }).optional()
			})
		)
		.min(1)
		.max(40)
		.refine(
			(steps) => new Set(steps.map(({ id }) => id)).size === steps.length,
			'Duplicate dependency ID'
		)
});

function payload(value: TrackerItemValue): unknown {
	if (typeof value !== 'string') return value;
	try {
		return JSON.parse(value);
	} catch {
		return undefined;
	}
}

export function readTrackerWorkstream(value: TrackerItemValue): TrackerWorkstream | undefined {
	return workstream.safeParse(payload(value)).data;
}

export const trackerWorkstream = readTrackerWorkstream;

export function normalizeTrackerWorkstream(value: TrackerItemValue): string | null {
	if (value === null || value === '') return null;
	const parsed = readTrackerWorkstream(value);
	if (!parsed)
		throw trackerItemError(
			'workstream requires an ISO review_at and ordered, unique full dependency IDs with actions'
		);
	return JSON.stringify(parsed);
}

export function normalizeTrackerWorkstreamEvidence(value: TrackerItemValue): string {
	const text = action.safeParse(value).data;
	if (!text) throw trackerItemError('workstream evidence must be between 1 and 300 characters');
	return text;
}

export const urgentWorkstreamAlertKind = 'urgent-workstream-stalled';

export function describeUrgentWorkstream(report: TrackerUrgentWorkstream): string {
	const { blocker, evidence, holds, next, owner, review_at } = report;
	return [
		`Next [${next.id}] ${next.owner}: ${next.action}.`,
		blocker &&
			`Oldest upstream blocker [${blocker.id}] since ${iso(blocker.at)}: ${blocker.reason}.`,
		`Last evidence [${evidence.id}] ${iso(evidence.at)}: ${evidence.text}.`,
		...holds.map(
			({ id, reason, review_at, overdue }) =>
				`Hold [${id}] (${overdue ? 'review overdue' : 'deferred'}): ${reason}; review ${review_at}.`
		),
		`Workstream owner: ${owner}; next review ${review_at}. Stalled since ${iso(report.stalled_since)}.`
	]
		.filter(Boolean)
		.join(' ');
}

function iso(at: number) {
	return new Date(at).toISOString();
}
