import { areaClaimsSchema } from '../protocol/areaLandingClaims';
import type { Row } from './importSnapshot.types';
import { initializeOutgoingDrafts } from '../reviews-drafts/OutgoingDraftStore';
import { canonicalDraftBytes, sha256Hex } from '../reviews-drafts/outgoingDraftCodec';

const flags = new Set([
	'sensitive',
	'schedule_off',
	'adapter_closed',
	'deleted',
	'resolved',
	'needs_daniel',
	'auto',
	'schedule_never'
]);

export async function draftHashes(table: string, rows: Row[]) {
	if (table !== 'outgoing_drafts') return [];
	return Promise.all(
		rows.map((row) => sha256Hex(canonicalDraftBytes(JSON.parse(String(row.message)))))
	);
}

function projectItem(sql: SqlStorage, row: Row) {
	const { id, clocks, updated_at, ...state } = row;
	for (const key of flags) {
		const value = state[key];
		if (typeof value === 'string' && /^[01](\.0)?$/.test(value)) state[key] = Number(value);
	}
	sql.exec(
		'INSERT INTO items(id,state,clocks,updated_at) VALUES (?,?,?,?)',
		id,
		JSON.stringify(state),
		clocks,
		updated_at
	);
}

function projectDraft(sql: SqlStorage, r: Row, hash: string) {
	sql.exec(
		`INSERT INTO outgoing_drafts(id,item_id,conversation_id,created_by,created_at,
 message_json,approved_sha256,revision,status,delivery,updated_by,updated_at,receipt_json,attempt)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
		r.id,
		r.itemId,
		r.conversationId,
		r.by,
		r.at,
		r.message,
		hash,
		r.revision,
		r.status,
		r.delivery,
		r.updatedBy,
		r.updatedAt,
		r.receipt,
		r.attempt
	);
}

/** Native rows remain in the snapshot. Only project known Worker models, never execute input SQL. */
export function projectRows(
	sql: SqlStorage,
	table: string,
	rows: Row[],
	{ source, hashes }: { source: string; hashes: string[] }
) {
	if (table === 'tracker_area_claims') return projectClaims(sql, rows);
	initializeProjection(sql, table);
	for (const [i, r] of rows.entries()) {
		switch (table) {
			case 'items':
				projectItem(sql, r);
				break;
			case 'item_notes':
				sql.exec(
					'INSERT INTO item_notes(item_id,hlc,node,text) VALUES(?,?,?,?)',
					r.item_id,
					r.hlc,
					r.node,
					r.text
				);
				break;
			case 'ops':
				projectOp(sql, r);
				break;
			case 'runs':
				projectRun(sql, r, source);
				break;
			case 'machines':
				sql.exec(
					'INSERT INTO machines(node,sample,updated_at) VALUES(?,?,?)',
					r.node,
					r.sample,
					r.received_at
				);
				break;
			case 'outgoing_drafts':
				projectDraft(sql, r, hashes[i]);
				break;
			case 'meta':
				sql.exec('INSERT OR REPLACE INTO meta(k,v) VALUES(?,?)', r.k, r.v);
				break;
		}
	}
}

function projectOp(sql: SqlStorage, r: Row) {
	sql.exec(
		'INSERT INTO ops(seq,op_id,item_id,fields,hlc,node,received_at,actor) VALUES (?,?,?,?,?,?,?,?)',
		r.seq,
		r.op_id,
		r.item_id,
		r.fields,
		r.hlc,
		r.node,
		r.received_at,
		r.actor ?? null
	);
}

function projectRun(sql: SqlStorage, r: Row, source: string) {
	sql.exec(
		'INSERT INTO runs(id,node,payload,updated_at) VALUES(?,?,?,?)',
		String(r.id),
		source,
		JSON.stringify({ ...r, node: source }),
		r.ended_at ?? r.started_at ?? r.queued_at
	);
}
function projectClaims(sql: SqlStorage, rows: Row[]) {
	sql.exec(areaClaimsSchema);
	for (const r of rows)
		sql.exec(
			'INSERT INTO area_claims(id,repo,node,token,attempt,areas) VALUES(?,?,?,?,?,?)',
			r.id,
			r.repo,
			r.node,
			r.token,
			r.attempt,
			r.areas
		);
}
function initializeProjection(sql: SqlStorage, table: string) {
	if (table === 'outgoing_drafts') initializeOutgoingDrafts(sql);
}
