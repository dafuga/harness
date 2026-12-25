import type { IncomingMessage } from 'node:http';
import type { BrowserTask } from '../../../../packages/remote/src/models/networking-security/RemoteBrowser.types';
import { browserFacts } from '../../../../packages/remote/src/validators/networking-security/browserFacts';

const longest = 1024;

/**
 * What the agent says it opens the browser for. Only `POST /open` may have a body, and only a small
 * one with these two names. Undefined refuses the request.
 */
export async function openTask(request: IncomingMessage): Promise<BrowserTask | undefined> {
	const { headers, method, url } = request;
	if (headers['transfer-encoding']) return undefined;
	const length = Number(headers['content-length'] ?? 0);
	if (length === 0) return {};
	if (method !== 'POST' || url !== '/open' || !(length <= longest)) return undefined;
	const chunks: Buffer[] = [];
	for await (const chunk of request) chunks.push(chunk as Buffer);
	const facts = parsed(Buffer.concat(chunks).toString('utf8'));
	return facts && !('state' in facts) ? facts : undefined;
}

function parsed(text: string) {
	try {
		return browserFacts(JSON.parse(text));
	} catch {
		return undefined;
	}
}
