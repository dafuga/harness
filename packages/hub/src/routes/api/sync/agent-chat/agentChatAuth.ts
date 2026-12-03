// @harness-uid u_a6uvmpbi3v
import type {
	SealedChainEntry,
	SealedChainState
} from '../../../../../../remote/src/models/networking-security/Sealed.types';
import { verifyAgentChatProof } from '../../../../../../remote/src/utils/networking-security/agentChatProof';
import { sealedChain } from '../../../../../../remote/src/utils/networking-security/sealedChain';
import { isScopeId } from '../syncScope';
import { readSyncText, syncProblem } from '../syncHttp';
import type { SyncCall } from '../syncPolicy.types';
import type { AgentChatCall } from './agentChatCall.types';

const requestLimit = 181_000;
const chainLimit = 2_000;

async function accountChain(call: SyncCall) {
	const rows = await call.deps.db
		.prepare('SELECT entry FROM sealed_chain WHERE account = ? ORDER BY seq LIMIT ?')
		.bind(call.account, chainLimit + 1)
		.all<{ entry: string }>();
	if (rows.results.length > chainLimit) return null;
	try {
		const entries = rows.results.map(({ entry }) => JSON.parse(entry) as SealedChainEntry);
		return await sealedChain(entries, { account: call.account });
	} catch {
		return null;
	}
}

function parseBody(body: string): unknown {
	if (!body) return null;
	try {
		return JSON.parse(body);
	} catch {
		return undefined;
	}
}

function chatMember(chain: SealedChainState, deviceId: string, scope: string) {
	const device = chain.devices[deviceId];
	if (!chain.scopes[scope] || !device?.active || device.role === 'recovery') return null;
	return device.scopes.includes(scope) ? device : null;
}

/** A signed-in session and proof of possession of an enrolled chat device key. */
export async function agentChatCall(call: SyncCall): Promise<AgentChatCall | Response> {
	const scope = call.parts[1];
	if (!isScopeId(scope)) return syncProblem(400, 'invalid-scope');
	const proof = call.request.headers.get('X-Harness-Chat-Proof');
	if (!proof) return syncProblem(403, 'device-proof-required');
	const text = await readSyncText(call.request, requestLimit);
	if (text === null) return syncProblem(413, 'body-too-large');
	const body = parseBody(text);
	if (body === undefined) return syncProblem(400, 'invalid-input');
	const chain = await accountChain(call);
	const device = chain && chatMember(chain, call.device, scope);
	if (!chain || !device) return syncProblem(403, 'chat-device-denied');
	const bound = {
		account: call.account,
		device: call.device,
		method: call.request.method,
		path: call.url.pathname + call.url.search,
		body: text
	};
	if (!(await verifyAgentChatProof(bound, proof, device.signingPublic, call.deps.now)))
		return syncProblem(403, 'invalid-device-proof');
	return { ...call, chain, scope, body };
}

/** D1 checks this in the same statement as each mutation so a revocation wins the race. */
export const currentChatChain = `EXISTS (
	SELECT 1 FROM sealed_chain current WHERE current.account = ?1 AND current.hash = ?2
	AND NOT EXISTS (
		SELECT 1 FROM sealed_chain newer WHERE newer.account = ?1 AND newer.seq > current.seq
	)
)`;
