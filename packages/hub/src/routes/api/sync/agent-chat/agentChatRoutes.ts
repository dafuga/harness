// @harness-uid u_rt7zcprrmy
import { syncProblem } from '../syncHttp';
import type { SyncCall } from '../syncPolicy.types';
import { isObjectId } from '../syncScope';
import { agentChatCall } from './agentChatAuth';
import type { AgentChatCall } from './agentChatCall.types';
import {
	acknowledgeAgentChatMessage,
	agentChatMessages,
	agentChatOutbox,
	appendAgentChatMessage
} from './agentChatMessages';
import { agentChatThreads, putAgentChatThread, readAgentChatThread } from './agentChatThreads';

export async function serveAgentChat(call: SyncCall): Promise<Response> {
	const checked = await agentChatCall(call);
	if (checked instanceof Response) return checked;
	const [, , chat, subpath] = checked.parts;
	if (chat === undefined) return agentChatThreads(checked);
	if (chat === 'outbox') return serveOutbox(checked, subpath);
	if (!isObjectId(chat)) return syncProblem(400, 'invalid-chat');
	return serveThread(checked, chat, subpath);
}

function serveThread(
	call: AgentChatCall,
	chat: string,
	subpath: string | undefined
): Promise<Response> {
	const method = call.request.method;
	if (subpath === 'read' && method === 'POST') return readAgentChatThread(call, chat);
	if (subpath !== undefined) return Promise.resolve(syncProblem(404, 'unknown-chat-route'));
	if (method === 'GET') return agentChatMessages(call, chat);
	if (method === 'PUT') return putAgentChatThread(call, chat);
	return appendAgentChatMessage(call, chat);
}

function serveOutbox(call: AgentChatCall, id: string | undefined): Promise<Response> {
	const method = call.request.method;
	if (method === 'GET' && id === undefined) return agentChatOutbox(call);
	if (method === 'PUT' && isObjectId(id)) return acknowledgeAgentChatMessage(call, id);
	return Promise.resolve(syncProblem(404, 'unknown-outbox-route'));
}
