// @harness-uid u_g7kdpz7bel
import { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import { liveLaunchRun } from '../../../repositories/projects-sessions/tracker-dispatch-repository/dispatchCommit';
import { dependencyWaitFor } from '../tracker-native-runtime-service/trackerDependencyWaits';
import { readTrackerApproval } from '../tracker-native-runtime-service/trackerApprovalWaits';
import { randomBytes, randomUUID } from 'node:crypto';
import { dispatchLaunchSource } from '../../../repositories/projects-sessions/tracker-dispatch-repository/dispatchItemFields';
import type { SqliteDatabase } from '../../../core/development-tooling/sqliteTypes';
import type { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import { hasRecoveryBrief } from '../tracker-native-runtime-service/trackerRecoveryHistory';
import type {
	TrackerItemInput,
	TrackerItemValue
} from '../../../utils/projects-sessions/normalizeTrackerItemFields.types';
import type {
	TrackerItemAction,
	TrackerItemMutationContext,
	TrackerItemMutation,
	TrackerItemSnapshot
} from '../../../utils/projects-sessions/planTrackerItemMutation.types';
import type { TrackerLocalApiOptions } from '../TrackerLocalApiService.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { trackerItemTransitions } from '../../../utils/projects-sessions/trackerItemTransitions';

import { trackerItemError } from '../../../utils/projects-sessions/trackerItemError';

const maxBodyBytes = 1024 * 1024;
const itemAlphabet = '0123456789abcdefghjkmnpqrstvwxyz';

export function itemMutation(
	action: TrackerItemAction | 'add',
	id: string,
	body: TrackerItemInput,
	items: TrackerItemReadRepository
): TrackerItemMutation {
	return action === 'add'
		? { action, itemId: newItemId(), body }
		: { action, item: items.resolve(id), body };
}

export function trackerMutationBody(
	body: TrackerItemInput,
	action: TrackerItemAction | 'add' | undefined,
	actor: string | null,
	canLaunch: boolean
): TrackerItemInput {
	if ((action === 'park' || action === 'move-on') && !isDaniel(actor))
		throw trackerItemError('only Daniel can park or close a next step', 403);
	if (action !== 'add' || !canLaunch || !isDanielOrChief(actor)) return body;
	if (body.later || body.auto !== undefined || !launchableCreation(body)) return body;
	return { ...body, auto: true };
}

function isDanielOrChief(actor: string | null) {
	return isDaniel(actor) || /^(?:cos|chief[-_ ]of[-_ ]staff)$/i.test(actorName(actor));
}

function isDaniel(actor: string | null) {
	return /^(?:daniel(?: fugere)?|danielfugere)$/i.test(actorName(actor));
}

function actorName(actor: string | null) {
	return actor?.split('@')[0]?.trim() ?? '';
}

function launchableCreation(body: TrackerItemInput) {
	return (
		(body.kind ?? 'task') === 'task' &&
		!body.every &&
		![body.flag, body.question, body.needs_daniel, body.next_step].some(Boolean) &&
		(!body.status || body.status === 'open' || body.status === 'in_progress')
	);
}

export function itemAction(
	method: string,
	id: string | undefined,
	verb: string | undefined
): TrackerItemAction | 'add' | undefined {
	if (verb) {
		if (method !== 'POST' || verb === 'remove') return undefined;
		return Object.hasOwn(trackerItemTransitions, verb) ? (verb as TrackerItemAction) : undefined;
	}
	if (!id) return method === 'POST' ? 'add' : undefined;
	if (method === 'PATCH') return 'update';
	return method === 'DELETE' ? 'remove' : undefined;
}

function newItemId(): string {
	return Array.from(randomBytes(10), (byte) => itemAlphabet[byte & 31]).join('');
}

export const trackerSessionItemPrefix = 'harness_tracker_session_item:';

function sessionRunId(sessionRun: TrackerItemValue): number | undefined {
	if (typeof sessionRun !== 'string' || !/^[1-9][0-9]{0,15}$/.test(sessionRun)) return undefined;
	const id = Number(sessionRun);
	return Number.isSafeInteger(id) ? id : undefined;
}

function runsTable(database: SqliteDatabase): boolean {
	return Boolean(
		database.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'runs'").get()
	);
}

/** A manual-session binding names a managed run of another item (the parent session). */
export function trackerSessionBindingValid(
	database: SqliteDatabase,
	itemId: string,
	sessionRun: TrackerItemValue
): boolean {
	const id = sessionRunId(sessionRun);
	if (id === undefined || !runsTable(database)) return false;
	return Boolean(
		database
			.prepare(`SELECT 1 FROM runs WHERE id = ? AND item_id <> ? AND tmux GLOB 'auto-*-r*'`)
			.get(id, itemId)
	);
}

/**
 * Starting work must leave the item recoverable: a managed run to resume, a brief the launcher
 * can relaunch from, or the live session that owns it recorded as its binding. An item already
 * in progress is unchanged by a repeated start, so it needs none of these.
 */
export function guardTrackerItemStart({
	database,
	item,
	sessionRun
}: {
	database: SqliteDatabase;
	item: TrackerItem;
	sessionRun: TrackerItemValue;
}): void {
	if (item.status === 'in_progress') return;
	if (runsTable(database)) {
		const managed = database.prepare('SELECT 1 FROM runs WHERE item_id = ? LIMIT 1').get(item.id);
		if (managed) return;
	}
	if (hasRecoveryBrief(item)) return;
	if (trackerSessionBindingValid(database, item.id, sessionRun)) return;
	throw trackerItemError(
		`cannot start ${item.id.slice(0, 6)}: item has no managed run, launch brief, or manual session binding. ` +
			`Add a brief with tracker note ${item.id} "<resume brief>", launch it with tracker launch, ` +
			'or start it from the session that owns the work.',
		409
	);
}

export function recordTrackerSessionItem(
	database: SqliteDatabase,
	itemId: string,
	sessionRun: TrackerItemValue
): void {
	const id = sessionRunId(sessionRun);
	if (id === undefined || !runsTable(database)) return;
	database
		.prepare(
			`INSERT OR IGNORE INTO meta(k, v)
		SELECT ?, ? FROM runs WHERE id = ? AND item_id <> ? AND tmux GLOB 'auto-*-r*'`
		)
		.run(`${trackerSessionItemPrefix}${id}:${itemId}`, itemId, id, itemId);
}

export async function readItemBody(
	request: Request,
	maximum: number = maxBodyBytes
): Promise<TrackerItemInput> {
	if (!request.body) return {};
	const reader = request.body.getReader();
	const chunks: Uint8Array[] = [];
	let size = 0;
	try {
		for (let part = await reader.read(); !part.done; part = await reader.read()) {
			size += part.value.byteLength;
			if (size > maximum) {
				void reader.cancel().catch(() => {});
				throw trackerItemError('body too large', 413);
			}
			chunks.push(part.value);
		}
	} finally {
		reader.releaseLock();
	}
	return size ? parseItemBody(Buffer.concat(chunks, size).toString('utf8')) : {};
}

function parseItemBody(text: string): TrackerItemInput {
	let value: unknown;
	try {
		value = JSON.parse(text);
	} catch {
		throw trackerItemError('invalid JSON body');
	}
	if (!value || typeof value !== 'object' || Array.isArray(value)) {
		throw trackerItemError('JSON body must be an object');
	}
	return value as TrackerItemInput;
}

/** Resolve the clock, duplicate candidates and launch policy used for one local write. */
export function itemMutationContext(
	store: TrackerPersistenceService,
	items: TrackerItemReadRepository,
	options: TrackerLocalApiOptions,
	explicitLaunch = false
): TrackerItemMutationContext {
	const { planLaunch, runs } = options;
	const now = options.now?.() ?? store.now();
	return {
		node: store.node,
		now,
		timeZone: options.timeZone,
		launchNonce: randomUUID(),
		candidates: items.candidates(now),
		canResumeArtifactWait: (item, override) => {
			const wait = dependencyWaitFor(store.database, item);
			if (!wait?.upstreamId || wait.upstreamId === item.id) return false;
			const history = runs ?? new TrackerRunReadRepository(store.database, store.node);
			if (history.list({ itemId: item.id }).some((run) => liveLaunchRun(run, store.node, now)))
				return false;
			if (wait.approvalSince && !readTrackerApproval(store.database, wait)) return false;
			return override || items.resolve(wait.upstreamId).status === 'done';
		},
		readJournalNotes: (id) => items.getStored(id).notes_log.map(({ text }) => text),
		validateModel: options.validateModel,
		planLaunch:
			planLaunch &&
			((fields, current) =>
				planLaunch(
					fields,
					current && canReplaceLaunch(store, current, runs, explicitLaunch)
						? { ...current, auto: null }
						: current,
					explicitLaunch ? 'manual' : 'automatic'
				))
	};
}

function canReplaceLaunch(
	store: TrackerPersistenceService,
	item: TrackerItemSnapshot,
	runs: TrackerLocalApiOptions['runs'],
	explicitLaunch: boolean
): boolean {
	const { id, auto } = item;
	if (!auto) return false;
	const replaceBlocked = explicitLaunch && (Boolean(item.resolved) || !item.needs_daniel);
	if (runs?.launchConsumed(id, auto, replaceBlocked)) return true;
	if (!explicitLaunch || runs?.list({ itemId: id }).some(({ auto_token }) => auto_token === auto))
		return false;
	const origin = store.database
		.prepare(`SELECT ${dispatchLaunchSource} AS source FROM items i WHERE i.id = ?`)
		.get(id) as { source: string };
	return origin.source !== 'manual';
}
