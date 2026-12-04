// @harness-uid u_lhomanabi3
import { ringAccount } from '../syncAccount';
import { queryNumber, syncJson, syncProblem } from '../syncHttp';
import { currentChatChain } from './agentChatAuth';
import type { AgentChatCall, AgentChatPageRow } from './agentChatCall.types';
import { namedChatEnvelope } from './agentChatInput';

const pageSize = 30;
const pageBytes = 512 * 1024;
const expiry = 365 * 24 * 60 * 60 * 1000;

function capMessages(rows: AgentChatPageRow[]) {
	let bytes = 0;
	const messages = [];
	for (const row of rows) {
		bytes += row.envelope.length;
		if (messages.length >= pageSize || (messages.length > 0 && bytes > pageBytes)) break;
		messages.push({
			chatId: row.chat_id,
			id: row.message_id,
			envelope: row.envelope,
			sequence: row.sequence,
			delivery: row.delivery
		});
	}
	return { messages, more: rows.length > messages.length };
}

export async function agentChatMessages(call: AgentChatCall, chatId: string): Promise<Response> {
	const before = queryNumber(call.url, 'before', Number.MAX_SAFE_INTEGER);
	const after = queryNumber(call.url, 'after', 0);
	const newer = call.url.searchParams.has('after');
	if (
		before === null ||
		before < 1 ||
		after === null ||
		after < 0 ||
		(newer && call.url.searchParams.has('before'))
	)
		return syncProblem(400, 'invalid-cursor');
	const direction = newer ? '> ?5 ORDER BY sequence ASC' : '< ?5 ORDER BY sequence DESC';
	const rows = await call.deps.db
		.prepare(
			`SELECT sequence, message_id, chat_id, envelope, delivery FROM agent_chat_messages
		WHERE account = ?1 AND scope = ?2 AND chat_id = ?3
		AND EXISTS (
			SELECT 1 FROM agent_chats WHERE account = ?1 AND scope = ?2 AND chat_id = ?3 AND updated_at > ?4
		)
		AND sequence ${direction} LIMIT ?6`
		)
		.bind(
			call.account,
			call.scope,
			chatId,
			call.deps.now - expiry,
			newer ? after : before,
			pageSize + 1
		)
		.all<AgentChatPageRow>();
	return syncJson(capMessages(rows.results));
}

export async function appendAgentChatMessage(
	call: AgentChatCall,
	chatId: string
): Promise<Response> {
	const input = namedChatEnvelope(call);
	if (!input || input.header.revision !== 1) return syncProblem(400, 'invalid-envelope');
	const { db, now } = call.deps;
	const { account, scope, chain, device } = call;
	const { envelope, target, header } = input;
	const id = header.objectId;
	const insert = db
		.prepare(
			`INSERT INTO agent_chat_messages (
			account, scope, chat_id, message_id, epoch, envelope, sender, target, delivery, received_at
		) SELECT ?1, ?3, ?4, ?5, ?6, ?7, ?8, ?9, CASE WHEN ?9 IS NULL THEN NULL ELSE 'queued' END, ?10
		WHERE ${currentChatChain} AND EXISTS (SELECT 1 FROM agent_chats WHERE account = ?1 AND scope = ?3 AND chat_id = ?4)
		ON CONFLICT(account, scope, message_id) DO NOTHING`
		)
		.bind(account, chain.head, scope, chatId, id, header.epoch, envelope, device, target, now);
	const update = db
		.prepare(
			`UPDATE agent_chats SET updated_at = MAX(updated_at, COALESCE((
			SELECT received_at FROM agent_chat_messages WHERE account = ?1 AND scope = ?3 AND chat_id = ?4 AND message_id = ?5
		), updated_at)) WHERE account = ?1 AND scope = ?3 AND chat_id = ?4 AND ${currentChatChain}`
		)
		.bind(account, chain.head, scope, chatId, id);
	const receipt = db
		.prepare(
			`SELECT sequence FROM agent_chat_messages WHERE account = ?1 AND scope = ?3 AND chat_id = ?4 AND message_id = ?5
		AND ${currentChatChain}`
		)
		.bind(account, chain.head, scope, chatId, id);
	const [inserted, , selected] = await db.batch<{ sequence: number }>([insert, update, receipt]);
	const message = selected?.results[0];
	if (!message) return syncProblem(409, 'chat-or-chain-changed');
	if (inserted?.meta.changes) await ringAccount(call.deps.accounts, account, 'chat');
	return syncJson({ sequence: message.sequence }, inserted?.meta.changes ? 201 : 200);
}

export async function agentChatOutbox(call: AgentChatCall): Promise<Response> {
	const rows = await call.deps.db
		.prepare(
			`SELECT sequence, message_id, chat_id, envelope, delivery FROM agent_chat_messages
		WHERE account = ?1 AND scope = ?2 AND target = ?3 AND delivery = 'queued' AND received_at > ?4
		ORDER BY sequence ASC LIMIT ?5`
		)
		.bind(call.account, call.scope, call.device, call.deps.now - expiry, pageSize + 1)
		.all<AgentChatPageRow>();
	return syncJson(capMessages(rows.results));
}

function terminalDelivery(body: unknown) {
	if (!body || typeof body !== 'object' || !('status' in body) || Object.keys(body).length !== 1)
		return null;
	return ['delivered', 'refused', 'unconfirmed'].find((status) => status === body.status);
}

export async function acknowledgeAgentChatMessage(
	call: AgentChatCall,
	id: string
): Promise<Response> {
	const { account, scope, chain, device } = call;
	const status = terminalDelivery(call.body);
	if (!status) return syncProblem(400, 'invalid-delivery');
	const result = await call.deps.db
		.prepare(
			`UPDATE agent_chat_messages SET delivery = ?6
		WHERE account = ?1 AND scope = ?3 AND message_id = ?4 AND target = ?5 AND delivery = 'queued'
		AND ${currentChatChain}`
		)
		.bind(account, chain.head, scope, id, device, status)
		.run();
	if (result.meta.changes) {
		await ringAccount(call.deps.accounts, account, 'chat');
		return syncJson({ delivery: status });
	}
	const current = await call.deps.db
		.prepare(
			'SELECT delivery FROM agent_chat_messages WHERE account = ?1 AND scope = ?2 AND message_id = ?3 AND target = ?4'
		)
		.bind(account, scope, id, device)
		.first<{ delivery: string }>();
	return current?.delivery === status
		? syncJson({ delivery: status })
		: syncProblem(409, 'delivery-not-queued');
}
