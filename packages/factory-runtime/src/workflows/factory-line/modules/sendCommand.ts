// @harness-uid u_3irv65ruwq
import { z } from 'zod';
import { moduleSettings } from './moduleSettings';
import type { CommandReply } from './sendCommand.types';

const schema = z.strictObject({
	rejected: z.array(z.int().min(400).max(499)),
	accepted: z.array(z.int().min(200).max(299)).min(1).optional()
});

async function reply(
	response: Response,
	rejected: readonly number[],
	accepted: readonly number[]
): Promise<CommandReply> {
	const { status } = response;
	if (accepted.includes(status)) {
		const data = await response.json();
		return status === 200 ? { kind: 'reply', data } : { kind: 'reply', data, status };
	}
	await response.body?.cancel();
	return rejected.includes(response.status)
		? { kind: 'rejected', status: response.status }
		: { kind: 'lost' };
}

/** Send exactly once. It never retries: only the receiver knows whether a lost command landed. */
export function sendCommand(settings: {
	rejected: readonly number[];
	/** Statuses that carry a reply. Only 200 unless the receiver says "not yet" another way. */
	accepted?: readonly number[];
}) {
	const { rejected, accepted = [200] } = moduleSettings('send-command', schema, settings);
	return async (send: () => Promise<Response>): Promise<CommandReply> => {
		try {
			return await reply(await send(), rejected, accepted);
		} catch {
			return { kind: 'lost' };
		}
	};
}
