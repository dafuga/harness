// @harness-uid u_5zlfs3kcl2
import { ringAccount } from '../syncAccount';
import { syncJson, syncProblem } from '../syncHttp';
import { currentChatChain } from './agentChatAuth';
import type { AgentChatCall } from './agentChatCall.types';
import { namedChatEnvelope } from './agentChatInput';

const summaryLimit = 6_000;
const expiry = 365 * 24 * 60 * 60 * 1000;

export async function agentChatThreads(call: AgentChatCall): Promise<Response> {
	const cutoff = call.deps.now - expiry;
	await call.deps.db
		.prepare('DELETE FROM agent_chats WHERE account = ?1 AND scope = ?2 AND updated_at <= ?3')
		.bind(call.account, call.scope, cutoff)
		.run();
	const rows = await call.deps.db
		.prepare(
			`SELECT chats.chat_id AS chatId, summary AS envelope, revision, updated_at AS updatedAt,
			read_sequence AS readSequence, (
				SELECT count(*) FROM agent_chat_messages messages
				WHERE messages.account = chats.account AND messages.scope = chats.scope AND messages.chat_id = chats.chat_id
				AND messages.sequence > chats.read_sequence
			) AS unread
		FROM agent_chats chats WHERE account = ?1 AND scope = ?2 AND updated_at > ?3
		ORDER BY updated_at DESC, chat_id LIMIT 100`
		)
		.bind(call.account, call.scope, cutoff)
		.all();
	return syncJson({ chats: rows.results });
}

export async function putAgentChatThread(call: AgentChatCall, chatId: string): Promise<Response> {
	const input = namedChatEnvelope(call, chatId);
	if (!input || input.target !== null || input.envelope.length > summaryLimit)
		return syncProblem(400, 'invalid-summary');
	const { db, now } = call.deps;
	const { account, scope, chain } = call;
	const revision = input.header.revision!;
	const updated = await db
		.prepare(
			`INSERT INTO agent_chats (account, scope, chat_id, revision, summary, updated_at)
		SELECT ?1, ?3, ?4, ?5, ?6, ?7 WHERE ${currentChatChain}
		ON CONFLICT(account, scope, chat_id) DO UPDATE SET
			revision = excluded.revision, summary = excluded.summary
		WHERE excluded.revision > agent_chats.revision`
		)
		.bind(account, chain.head, scope, chatId, revision, input.envelope, now)
		.run();
	if (updated.meta.changes) {
		await ringAccount(call.deps.accounts, account, 'chat');
		return syncJson({ chatId, revision }, 201);
	}
	const same = await db
		.prepare(
			`SELECT revision FROM agent_chats WHERE account = ?1 AND scope = ?3 AND chat_id = ?4
		AND revision = ?5 AND summary = ?6 AND ${currentChatChain}`
		)
		.bind(account, chain.head, scope, chatId, revision, input.envelope)
		.first();
	return same ? syncJson({ chatId, revision }) : syncProblem(409, 'summary-or-chain-changed');
}

export async function readAgentChatThread(call: AgentChatCall, chatId: string): Promise<Response> {
	const sequence = call.body;
	if (typeof sequence !== 'number' || !Number.isSafeInteger(sequence) || sequence < 1)
		return syncProblem(400, 'invalid-read-sequence');
	const row = await call.deps.db
		.prepare(
			`UPDATE agent_chats SET read_sequence = MAX(read_sequence, ?5)
		WHERE account = ?1 AND scope = ?3 AND chat_id = ?4 AND ${currentChatChain}
		AND EXISTS (SELECT 1 FROM agent_chat_messages
			WHERE account = ?1 AND scope = ?3 AND chat_id = ?4 AND sequence = ?5)
		RETURNING read_sequence AS readSequence`
		)
		.bind(call.account, call.chain.head, call.scope, chatId, sequence)
		.first<{ readSequence: number }>();
	if (!row) return syncProblem(409, 'chat-or-chain-changed');
	await ringAccount(call.deps.accounts, call.account, 'chat');
	return syncJson(row);
}
