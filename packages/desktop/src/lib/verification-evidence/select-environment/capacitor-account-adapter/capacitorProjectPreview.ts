// @harness-uid u_djg3cju4tr
import type {
	AccountNativeCall,
	AccountNativeReply
} from '../../../../models/development-tooling/Environment.types';
import type { NativeProjectPreviewRequest } from '../../../../models/development-tooling/DesktopBridge.types';
import { decoded, failure, refusal, replyLimit } from './capacitorAccountCodec';
import { parseProjectPreviewResponse, projectPreviewCall } from './projectPreviewCodec';

const changed = 'The account on this phone changed. Reload and try again.';

export interface PreviewSessionPort {
	generation: () => number;
	request: (call: AccountNativeCall) => Promise<AccountNativeReply>;
	end: () => void;
}

/** Sends one allowlisted project preview call over the native Capacitor plugin without caching secrets. */
export async function sendCapacitorProjectPreview(
	port: PreviewSessionPort,
	input: Parameters<NativeProjectPreviewRequest>[0]
): Promise<{ status: number; data: unknown }> {
	const call = projectPreviewCall(input);
	const asked = port.generation();
	let reply: AccountNativeReply;
	try {
		reply = await port.request(call);
	} catch (cause) {
		const error = refusal(cause);
		if (asked === port.generation() && error.status === 401) port.end();
		throw error;
	}
	if (asked !== port.generation()) throw failure(401, 'superseded', changed);
	if (reply.status === 401) port.end();
	const text = new TextDecoder().decode(decoded(reply.data, replyLimit));
	return parseProjectPreviewResponse(Number(reply.status) || 0, text);
}
