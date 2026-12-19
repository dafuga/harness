// @harness-uid u_g7kdpz7bel
import { planTrackerItemMutation } from '../../../utils/projects-sessions/planTrackerItemMutation';
import { trackerItemError } from '../../../utils/projects-sessions/trackerItemError';
import { itemMutation, itemMutationContext, readItemBody } from './trackerLocalItemMutation';
import { trackerResponse } from './trackerLocalResponse';
import type { TrackerLocalApiDependencies } from '../TrackerLocalApiService.types';
import {
	escalateDefaultBranchCheckFailure,
	readDefaultBranchEscalations,
	recordDefaultBranchFixProof
} from './trackerDefaultBranchFailure';
import type {
	DefaultBranchEscalationInput,
	DefaultBranchEscalationRecord,
	DefaultBranchFailureDeps,
	DefaultBranchFixProofInput,
	OwnedBlockerInput
} from './trackerDefaultBranchFailure.types';

/** Create one owned blocker item for a confirmed default-branch check failure. */
export function createOwnedDefaultBranchBlocker(
	deps: DefaultBranchFailureDeps,
	info: OwnedBlockerInput
): string {
	const prText = info.pr ? `, PR #${info.pr}` : '';
	const logText = info.log ? `, log ${info.log}` : '';
	const rawName =
		info.checkId
			.split('/')
			.pop()
			?.replace(/\.[^.]+$/, '') ?? '';
	const shortCheck = rawName.length > 0 ? rawName : 'check';
	const note = `Confirmed default-branch failure on ${info.base} (${info.checkId}, request ${info.requestId}${prText}${logText}).`;
	const plan = deps.store.commitLocal(() => {
		const context = itemMutationContext(deps.store, deps.items, { now: () => info.now });
		const body = {
			title: `Fix default-branch failure in ${shortCheck}`,
			owner: info.owner,
			priority: 'high'
		};
		const next = planTrackerItemMutation(itemMutation('add', '', body, deps.items), context);
		return {
			result: next,
			operation: {
				itemId: next.itemId,
				fields: { ...next.fields, 'note+': note },
				actor: 'shared-checks'
			}
		};
	});
	return plan.itemId;
}

/** Record a blocker link note on an affected Tracker item. */
export function appendDefaultBranchBlockerNote(
	deps: DefaultBranchFailureDeps,
	itemId: string,
	record: DefaultBranchEscalationRecord
): void {
	deps.store.appendLocal({
		itemId,
		fields: {
			'note+': `Default-branch check ${record.checkId} failed on ${record.base}; linked blocker ${record.blockerId.slice(0, 6)} (owner: ${record.owner}).`
		},
		actor: 'shared-checks'
	});
}

/** HTTP handler for `/default-branch-failures[/escalate|/proof]`. */
export async function trackerDefaultBranchEndpoint(
	request: Request,
	parts: string[],
	dependencies: TrackerLocalApiDependencies
): Promise<Response> {
	const deps: DefaultBranchFailureDeps = {
		store: dependencies.store,
		items: dependencies.items,
		runs: dependencies.options.runs,
		now: dependencies.options.now,
		timeZone: dependencies.options.timeZone
	};
	if (request.method === 'GET' && parts.length === 1) {
		return trackerResponse(200, {
			escalations: Object.values(readDefaultBranchEscalations(deps))
		});
	}
	if (request.method === 'POST' && parts.length === 2) {
		const body = await readItemBody(request);
		if (parts[1] === 'escalate') {
			return trackerResponse(
				200,
				escalateDefaultBranchCheckFailure(deps, body as unknown as DefaultBranchEscalationInput)
			);
		}
		if (parts[1] === 'proof') {
			return trackerResponse(
				200,
				recordDefaultBranchFixProof(deps, body as unknown as DefaultBranchFixProofInput)
			);
		}
	}
	return trackerResponse(404, { error: `no route ${request.method} /${parts.join('/')}` });
}

export function resolveEscalationOwner(explicit?: string, itemOwner?: string | null): string {
	const trimmed = explicit?.trim();
	if (trimmed) return trimmed;
	const fallback = itemOwner?.trim();
	if (fallback) return fallback;
	return 'Chief of Staff';
}

export function resolveOptionalEscalationItem(deps: DefaultBranchFailureDeps, itemId?: string) {
	if (!itemId) return undefined;
	try {
		return deps.items.resolve(itemId);
	} catch {
		return undefined;
	}
}

export function requireEscalationText(value: unknown, field: string): string {
	const text = typeof value === 'string' ? value.trim() : '';
	if (!text) throw trackerItemError(`${field} is required`);
	return text;
}
