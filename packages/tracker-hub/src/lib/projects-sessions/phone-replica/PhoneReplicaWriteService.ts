import { applyItemProjection } from '../store/applyItemProjection';
import type { PhoneReplicaIntent, PhoneReplicaReceipt } from './phoneReplica.types';
import {
	needsOpenFlag,
	parsePhoneIntent,
	planPhoneMutation,
	statusGuarded
} from './phoneReplicaActions';
import { readVisiblePhoneItem } from './phoneReplicaProjection';
import { computeAttentionRevision, readFlagState } from './phoneReplicaProjectionMeta';
import { sha256Hex } from './phoneReplicaSanitize';

const receiptSchemaSql = `
	CREATE TABLE IF NOT EXISTS phone_replica_write_receipts (
		scope TEXT NOT NULL,
		intent_id TEXT NOT NULL,
		request_hash TEXT NOT NULL,
		PRIMARY KEY (scope, intent_id)
	);
`;

let hlcCounter = 0;

/** Commits scoped phone write intents with durable idempotency receipts inside the DO journal. */
export class PhoneReplicaWriteService {
	async prepare(
		fields: Record<string, unknown>,
		sql: SqlStorage,
		now: number
	): Promise<{
		intent: PhoneReplicaIntent;
		requestHash: string;
		currentRevision: string | null;
	}> {
		const intent = parsePhoneIntent(fields);
		const requestHash = await sha256Hex(JSON.stringify(intent));
		const visible = readVisiblePhoneItem(sql, intent.itemId, now);
		const currentRevision = visible ? await computeAttentionRevision(visible) : null;
		return { intent, requestHash, currentRevision };
	}

	commit(
		sql: SqlStorage,
		input: {
			scope: string;
			hubNode: string;
			now: number;
			intent: PhoneReplicaIntent;
			requestHash: string;
			currentRevision: string | null;
		}
	): { receipt: PhoneReplicaReceipt; mutated: boolean } {
		sql.exec(receiptSchemaSql);
		const prior = readExistingReceipt(sql, input.scope, input.intent, input.requestHash);
		if (prior) return { receipt: prior, mutated: false };
		const item = readVisiblePhoneItem(sql, input.intent.itemId, input.now);
		if (!item) return { receipt: conflict(input.intent, 'item'), mutated: false };
		if (!matchesGuards(input.intent, item, input.currentRevision)) {
			return { receipt: conflict(input.intent, 'attention'), mutated: false };
		}
		const fields = planPhoneMutation(input.intent, item, input.now);
		if (!fields) return { receipt: conflict(input.intent, 'duplicate'), mutated: false };
		writeMutationAndReceipt(sql, { ...input, fields });
		return { receipt: { intentId: input.intent.intentId, status: 'accepted' }, mutated: true };
	}
}

function readExistingReceipt(
	sql: SqlStorage,
	scope: string,
	intent: PhoneReplicaIntent,
	requestHash: string
): PhoneReplicaReceipt | undefined {
	const existing = sql
		.exec<{
			request_hash: string;
		}>(
			'SELECT request_hash FROM phone_replica_write_receipts WHERE scope = ? AND intent_id = ?',
			scope,
			intent.intentId
		)
		.toArray()[0];
	if (!existing) return undefined;
	return existing.request_hash === requestHash
		? { intentId: intent.intentId, status: 'accepted' }
		: conflict(intent, 'intent');
}

function matchesGuards(
	intent: PhoneReplicaIntent,
	item: NonNullable<ReturnType<typeof readVisiblePhoneItem>>,
	currentRevision: string | null
): boolean {
	const flag = readFlagState(item);
	if (intent.action !== 'note') {
		const openOk =
			!needsOpenFlag.has(intent.action) || (flag.needsDaniel === 1 && flag.resolved === 0);
		if (!openOk || intent.revision !== currentRevision) return false;
	}
	return !statusGuarded.has(intent.action) || String(item.state.status) === intent.expectedStatus;
}

function writeMutationAndReceipt(
	sql: SqlStorage,
	input: {
		scope: string;
		hubNode: string;
		now: number;
		intent: PhoneReplicaIntent;
		requestHash: string;
		fields: Record<string, unknown>;
	}
): void {
	const hlc = nextHlc(input.now, input.hubNode);
	const actor = input.intent.action === 'flag' ? 'Daniel@harness-studio' : 'Harness Studio';
	sql.exec(
		`INSERT INTO ops(op_id, item_id, fields, hlc, node, received_at, actor)
		 VALUES (?, ?, ?, ?, ?, ?, ?)`,
		hlc,
		input.intent.itemId,
		JSON.stringify(input.fields),
		hlc,
		input.hubNode,
		input.now,
		actor
	);
	applyItemProjection(sql, {
		op_id: hlc,
		item_id: input.intent.itemId,
		fields: input.fields,
		hlc,
		node: input.hubNode,
		actor
	});
	sql.exec(
		'INSERT INTO phone_replica_write_receipts(scope, intent_id, request_hash) VALUES (?, ?, ?)',
		input.scope,
		input.intent.intentId,
		input.requestHash
	);
}

function conflict(
	intent: PhoneReplicaIntent,
	reason: Extract<PhoneReplicaReceipt, { status: 'conflict' }>['reason']
): PhoneReplicaReceipt {
	return { intentId: intent.intentId, status: 'conflict', reason };
}

function nextHlc(now: number, node: string): string {
	hlcCounter = (hlcCounter + 1) % 1_000_000;
	return `${String(now).padStart(15, '0')}-${String(hlcCounter).padStart(6, '0')}-${node}`;
}
