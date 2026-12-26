// @harness-uid u_bl6xl2h4a3
import type { SqliteDatabase } from '../../../core/development-tooling/sqliteTypes';
import { trackerItemError } from '../../../utils/projects-sessions/trackerItemError';
import type { TrackerItemFields } from '../../../utils/projects-sessions/normalizeTrackerItemFields.types';
import type { TrackerDependencyWaitItem } from './trackerDependencyWaits.types';
import type { ProductionHandoff } from './trackerProductionHandoff.types';

const prefix = 'waiting for production PR ';
const next = {
	'ack-review': 'approve',
	approve: 'ack-rollout',
	'ack-rollout': 'installed',
	installed: 'complete'
} as const;

const usage =
	'Use tracker block ID "production #PR SHA | rollout owner | rollout ISO time | reason" --owner "review owner" --recheck "review ISO time"';

function validTime(value: string) {
	return (
		/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/.test(value) &&
		Number.isFinite(Date.parse(value))
	);
}

function parsePlan(text: string): ProductionHandoff {
	const [candidate, reviewer, reviewDue, operator, rolloutDue, cause, ...extra] = text
		.split('|')
		.map((part) => part.trim());
	const match = /^(#[1-9]\d*) ([a-f0-9]{40})$/i.exec(candidate);
	if (
		!match ||
		extra.length ||
		!cause ||
		!reviewer ||
		!operator ||
		[reviewer, operator].some((owner) => !/^[-a-zA-Z0-9_@. +]{1,80}$/.test(owner)) ||
		!validTime(reviewDue) ||
		!validTime(rolloutDue) ||
		Date.parse(reviewDue) >= Date.parse(rolloutDue)
	)
		throw trackerItemError(usage);
	return {
		pr: match[1],
		sha: match[2].toLowerCase(),
		reviewer,
		reviewDue,
		operator,
		rolloutDue,
		cause,
		step: 'ack-review'
	};
}

// Keep the candidate, both owners and the current prerequisite in one replicated field.
// A replacement block starts from scratch, even if a previous candidate was approved.
export function productionWait(reason?: string | null): ProductionHandoff | undefined {
	if (!reason?.startsWith(prefix)) return;
	const [step, ...parts] = reason.slice(prefix.length).split(' | ');
	if (step !== 'complete' && !Object.hasOwn(next, step)) return;
	try {
		return { ...parsePlan(parts.join(' | ')), step: step as ProductionHandoff['step'] };
	} catch {
		return;
	}
}

export function productionCheckpoint(wait: ProductionHandoff) {
	const review = wait.step === 'ack-review' || wait.step === 'approve';
	return review
		? { owner: wait.reviewer, due: wait.reviewDue }
		: { owner: wait.operator, due: wait.rolloutDue };
}

function checkpointFields(wait: ProductionHandoff) {
	const { pr, sha, reviewer, reviewDue, operator, rolloutDue, cause, step } = wait;
	const { owner, due } = productionCheckpoint(wait);
	const reason =
		prefix + [step, pr + ' ' + sha, reviewer, reviewDue, operator, rolloutDue, cause].join(' | ');
	return { blocked_reason: reason, blocked_owner: owner, blocked_recheck_at: due };
}

function openProductionWait(fields: TrackerItemFields, reason: string) {
	if (fields.blocked_on || !fields.blocked_owner || !fields.blocked_recheck_at)
		throw trackerItemError(usage);
	const [candidate, ...rest] = reason.slice('production '.length).split('|');
	const plan = parsePlan(
		[candidate, fields.blocked_owner, fields.blocked_recheck_at, ...rest].join('|')
	);
	const checkpoint = checkpointFields(plan);
	return { ...checkpoint, 'note+': 'Blocked: ' + checkpoint.blocked_reason };
}

function needsProductionPlan(reason: string) {
	const access = /\b(?:deploy(?:ment)?|rollout|install(?:ation)?)\b/i;
	const refused =
		/\b(?:denied|refused|no (?:deploy |write )?(?:access|permissions?)|lack(?:s|ing)? (?:deploy )?permissions?|sandbox write denial)\b/i;
	const review =
		/\breview\b/i.test(reason) &&
		/\b(?:production|rollout|install|deployment|deploy)\b/i.test(reason);
	return (access.test(reason) && refused.test(reason)) || review;
}

export function productionFields(
	item: TrackerDependencyWaitItem,
	fields: TrackerItemFields,
	action: string | undefined,
	actor: string | null
): TrackerItemFields {
	const wait = item.status === 'blocked' && productionWait(item.blocked_reason);
	const reason = String(fields.blocked_reason ?? '');
	if (action === 'block' && /^production\s+#/i.test(reason))
		return openProductionWait(fields, reason);
	if (reason.startsWith(prefix) || (action === 'block' && needsProductionPlan(reason)))
		throw trackerItemError(usage);
	const note = String(fields['note+'] ?? '');
	if (
		action === 'note' &&
		/^production (?:ack-review|approve|ack-rollout|installed)\b/i.test(note)
	) {
		if (!wait || wait.step === 'complete' || note !== 'production ' + wait.step + ' ' + wait.sha)
			throw trackerItemError('No matching production checkpoint for that step and SHA', 409);
		if (actor !== productionCheckpoint(wait).owner)
			throw trackerItemError('Only the named production checkpoint owner may confirm', 403);
		return {
			...checkpointFields({ ...wait, step: next[wait.step] }),
			'note+': note + ' by ' + actor
		};
	}
	if (
		wait &&
		(action === 'launch' ||
			action === 'block' ||
			fields.status === 'in_progress' ||
			fields.status === 'open' ||
			fields.status === 'done' ||
			Object.keys(fields).some((key) => key.startsWith('blocked_')))
	)
		throw trackerItemError(
			'Production handoff pending. Record the named checkpoint or replace the production block.',
			409
		);
	return {};
}

export function hasProductionBlock(database: SqliteDatabase, itemId: string) {
	const item = database
		.prepare("SELECT blocked_reason FROM items WHERE id = ? AND status = 'blocked' AND deleted = 0")
		.get(itemId) as { blocked_reason: string | null } | undefined;
	return Boolean(productionWait(item?.blocked_reason));
}
