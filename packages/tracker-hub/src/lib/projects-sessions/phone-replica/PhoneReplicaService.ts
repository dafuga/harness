import { parseBody } from '../protocol/hubRoutes';
import type {
	PhoneReplicaCaller,
	PhoneReplicaRouteContext,
	PhoneTrackerRow
} from './phoneReplica.types';
import { PhoneReplicaFeed } from './PhoneReplicaFeed';
import { deltaPage, expiredSnapshot, invalidCursor, snapshotPage } from './phoneReplicaPages';
import { projectPhoneReplicaRows } from './phoneReplicaProjection';
import { decodeBase64Url, encodeBase64Url } from './phoneReplicaSanitize';
import { PhoneReplicaWriteService } from './PhoneReplicaWriteService';

const phoneScope = /^[a-f0-9]{64}$/;
const maxPosition = 9_223_372_036_854_775_807n;
const privateHeaders = { 'cache-control': 'private, no-store' };

/** Serves bounded, scoped phone replica reads and durable writes inside the hub DO. */
export class PhoneReplicaService {
	readonly #feed = new PhoneReplicaFeed();
	readonly #writer = new PhoneReplicaWriteService();

	async pull(
		query: URLSearchParams,
		caller: PhoneReplicaCaller,
		context: PhoneReplicaRouteContext
	): Promise<Response> {
		const scope = query.get('scope') ?? '';
		const cursor = query.get('cursor');
		const continuation = query.get('continuation');
		if (!validPullParams(scope, cursor, continuation)) {
			return jsonResponse(400, { kind: 'error', code: 'invalidRequest' });
		}
		const now = context.now();
		const projected =
			continuation === null ? await projectPhoneReplicaRows(context.storage.sql, now) : undefined;
		const result = runFenced(context, (sql, fencedNow) =>
			executePull(this.#feed, sql, {
				scope,
				cursor,
				continuation,
				now: fencedNow,
				caller,
				dbId: context.dbId,
				projected
			})
		);
		if (!result) return jsonResponse(503, { kind: 'error', code: 'jobFenceInactive' });
		return jsonResponse(result.status, result.body);
	}

	async write(
		body: string,
		scopeHeader: string,
		caller: PhoneReplicaCaller,
		context: PhoneReplicaRouteContext
	): Promise<Response> {
		if (!phoneScope.test(scopeHeader)) return jsonResponse(403, { status: 'denied' });
		const prepared = await this.#writer.prepare(
			parseBody(body),
			context.storage.sql,
			context.now()
		);
		const outcome = runFenced(context, (sql, fencedNow) => {
			this.#feed.ensureSchema(sql);
			if (caller.scoped && !this.#feed.claimScope(sql, scopeHeader, caller.peer)) {
				return { status: 403 as const, body: { status: 'denied' }, mutated: false };
			}
			const { receipt, mutated } = this.#writer.commit(sql, {
				scope: scopeHeader,
				hubNode: context.hubNode,
				now: fencedNow,
				...prepared
			});
			return { status: 200 as const, body: receipt, mutated };
		});
		if (!outcome) return jsonResponse(503, { kind: 'error', code: 'jobFenceInactive' });
		if (outcome.mutated) context.onMutation?.();
		return jsonResponse(outcome.status, outcome.body);
	}
}

function executePull(
	feed: PhoneReplicaFeed,
	sql: SqlStorage,
	input: {
		scope: string;
		cursor: string | null;
		continuation: string | null;
		now: number;
		caller: PhoneReplicaCaller;
		dbId: string;
		projected?: PhoneTrackerRow[];
	}
): { status: number; body: unknown } {
	const epoch = feed.ensureSchema(sql);
	if (input.caller.scoped && !feed.claimScope(sql, input.scope, input.caller.peer)) {
		return { status: 403, body: { kind: 'error', code: 'scopeDenied' } };
	}
	if (input.continuation !== null) {
		return {
			status: 200,
			body: continueSnapshot(feed, sql, {
				scope: input.scope,
				continuation: input.continuation,
				now: input.now
			})
		};
	}
	return { status: 200, body: pullFromFeed(feed, sql, { ...input, epoch }) };
}

function pullFromFeed(
	feed: PhoneReplicaFeed,
	sql: SqlStorage,
	input: {
		scope: string;
		cursor: string | null;
		epoch: string;
		now: number;
		dbId: string;
		projected?: PhoneTrackerRow[];
	}
) {
	const { scope, cursor, epoch, now, dbId, projected } = input;
	const sequence = cursor === null ? null : decodeCursor(dbId, epoch, scope, cursor);
	if (cursor !== null && sequence === null) return invalidCursor;
	feed.applyProjectedRows(sql, projected ?? [], now);
	if (cursor === null || sequence === null) {
		const snapshot = {
			id: crypto.randomUUID(),
			startedAt: now,
			cursor: encodeCursor(dbId, epoch, scope, feed.head(sql)),
			rows: feed.current(sql)
		};
		const first = snapshotPage(snapshot, 0);
		if (first.continuation !== null) feed.saveSnapshot(sql, scope, snapshot);
		return first;
	}
	const since = BigInt(sequence);
	if (since < feed.floor(sql) || since > BigInt(feed.head(sql))) return invalidCursor;
	const { sequence: next, reply } = deltaPage(feed.after(sql, sequence), { cursor, sequence, now });
	return { ...reply, cursor: encodeCursor(dbId, epoch, scope, next) };
}

function continueSnapshot(
	feed: PhoneReplicaFeed,
	sql: SqlStorage,
	input: { scope: string; continuation: string; now: number }
) {
	const match = /^([a-f0-9-]{36}):(\d{1,4})$/.exec(input.continuation);
	const snapshot = feed.loadSnapshot(sql, input.scope, input.now);
	if (!snapshot || match?.[1] !== snapshot.id) return expiredSnapshot;
	const offset = Number(match[2]);
	return offset > 0 && offset < snapshot.rows.length
		? snapshotPage(snapshot, offset)
		: expiredSnapshot;
}

function runFenced<T>(
	context: PhoneReplicaRouteContext,
	fn: (sql: SqlStorage, now: number) => T
): T | undefined {
	if (context.fence) return context.fence.run('phone-replica', fn);
	return context.storage.transactionSync(() => fn(context.storage.sql, context.now()));
}

function validPullParams(
	scope: string,
	cursor: string | null,
	continuation: string | null
): boolean {
	return (
		phoneScope.test(scope) &&
		!(cursor !== null && continuation !== null) &&
		fits(cursor, 512) &&
		fits(continuation, 48)
	);
}

function fits(value: string | null, max: number): boolean {
	return value === null || (value.length > 0 && value.length <= max);
}

function encodeCursor(dbId: string, epoch: string, scope: string, sequence: string): string {
	return encodeBase64Url(JSON.stringify([dbId, epoch, scope, sequence]));
}

function decodeCursor(dbId: string, epoch: string, scope: string, cursor: string): string | null {
	const raw = decodeBase64Url(cursor);
	if (!raw) return null;
	try {
		const decoded: unknown = JSON.parse(raw);
		if (!Array.isArray(decoded) || decoded.length !== 4) return null;
		const seq: unknown = decoded[3];
		const validSeq =
			typeof seq === 'string' && /^(0|[1-9]\d{0,18})$/.test(seq) && BigInt(seq) <= maxPosition;
		return validSeq && encodeCursor(dbId, epoch, scope, seq) === cursor ? seq : null;
	} catch {
		return null;
	}
}

function jsonResponse(status: number, body: unknown): Response {
	return Response.json(body, { status, headers: privateHeaders });
}
