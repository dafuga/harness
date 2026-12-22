import { applyChangeOnce } from '@dafuga01/factory-runtime/modules/applyChangeOnce';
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

/** A phone change carries its own id; an item carries no revision number, so guards check it. */
const applyOnce = applyChangeOnce({ revision: 'none', journalPrefix: '', fence: false });

type ConflictReason = Extract<PhoneReplicaReceipt, { status: 'conflict' }>['reason'];
type VisibleItem = ReturnType<typeof readVisiblePhoneItem>;

interface CommitInput {
	scope: string;
	hubNode: string;
	now: number;
	intent: PhoneReplicaIntent;
	requestHash: string;
	currentRevision: string | null;
}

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
		input: CommitInput
	): { receipt: PhoneReplicaReceipt; mutated: boolean } {
		sql.exec(receiptSchemaSql);
		const { intent, requestHash } = input;
		const change = { id: intent.intentId, hash: requestHash, payload: input };
		const result = applyOnce(change, journalStore(sql, input), planChange);
		// Thrown so the surrounding transaction rolls back: never a half-saved change.
		if (!result.applied && result.reason === 'unconfirmed') throw result.cause;
		if (!result.applied && result.reason !== 'duplicate') {
			const why = result.reason === 'refused' ? result.why : 'intent';
			return { receipt: conflict(intent, why), mutated: false };
		}
		return {
			receipt: { intentId: intent.intentId, status: 'accepted' },
			mutated: result.applied
		};
	}
}

function journalStore(sql: SqlStorage, input: CommitInput) {
	return {
		find: (key: string) => {
			const existing = sql
				.exec<{
					request_hash: string;
				}>(
					'SELECT request_hash FROM phone_replica_write_receipts WHERE scope = ? AND intent_id = ?',
					input.scope,
					key
				)
				.toArray()[0];
			return existing && { hash: existing.request_hash, answer: null };
		},
		read: () => ({
			state: {
				item: readVisiblePhoneItem(sql, input.intent.itemId, input.now),
				fields: {} as Record<string, unknown>
			},
			revision: 0
		}),
		write: ({ state }: { state: { fields: Record<string, unknown> } }) => {
			writeMutationAndReceipt(sql, { ...input, fields: state.fields });
			return { revision: 0 };
		}
	};
}

function planChange(
	state: { item: VisibleItem; fields: Record<string, unknown> },
	input: CommitInput
):
	| { ok: true; state: typeof state; answer: null }
	| { ok: false; why: ConflictReason } {
	const { item } = state;
	if (!item) return { ok: false, why: 'item' };
	if (!matchesGuards(input.intent, item, input.currentRevision))
		return { ok: false, why: 'attention' };
	const fields = planPhoneMutation(input.intent, item, input.now);
	return fields
		? { ok: true, state: { item, fields }, answer: null }
		: { ok: false, why: 'duplicate' };
}

function matchesGuards(
	intent: PhoneReplicaIntent,
	item: NonNullable<VisibleItem>,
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
