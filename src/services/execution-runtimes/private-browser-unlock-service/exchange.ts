// @harness-uid u_5eoo74k57m
import { once } from 'node:events';
import { request, type IncomingMessage } from 'node:http';
import type { VaultProof } from '../../../validators/accounts-access/VaultWireValidator.types';
import type { ProtectedBrowserContainer } from '../PrivateBrowserUnlockService.types';

const replyMs = 8_000;
const maxReply = 16 * 1024;

/** One HTTP exchange over a private pipe. Any failure is undefined, with no detail to leak. */
export async function exchange(
	container: Pick<ProtectedBrowserContainer, 'connect'>,
	path: string,
	proof: VaultProof
): Promise<object | undefined> {
	const { deviceId, nonce, payload, signature } = proof;
	const body = JSON.stringify({ deviceId, nonce, payload, signature });
	const pipe = container.connect();
	const timer = setTimeout(() => pipe.destroy(new Error('No reply')), replyMs);
	try {
		const call = request({
			method: 'POST',
			path,
			host: 'profile',
			createConnection: () => pipe,
			headers: { 'Content-Length': Buffer.byteLength(body), Connection: 'close' }
		});
		call.end(body);
		const [reply] = (await once(call, 'response')) as [IncomingMessage];
		let text = '';
		for await (const chunk of reply.setEncoding('utf8') as AsyncIterable<string>) {
			text += chunk;
			if (text.length > maxReply) return undefined;
		}
		return reply.statusCode === 200 ? (JSON.parse(text) as object) : undefined;
	} catch {
		return undefined;
	} finally {
		clearTimeout(timer);
		pipe.destroy();
	}
}
