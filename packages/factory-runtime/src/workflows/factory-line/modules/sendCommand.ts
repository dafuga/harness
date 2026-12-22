// @harness-uid u_3irv65ruwq
import { z } from 'zod';
import { moduleSettings } from './moduleSettings';
import type { CommandReply } from './sendCommand.types';

const schema = z.strictObject({
	rejected: z.array(z.int().min(400).max(499)),
	/** The statuses whose body is a reply; 200 unless the receiver also answers 201 or 202. */
	accepted: z.array(z.int().min(200).max(299)).min(1).default([200])
});

async function reply(
	response: Response,
	{ rejected, accepted }: z.output<typeof schema>
): Promise<CommandReply> {
	if (accepted.includes(response.status)) return { kind: 'reply', data: await response.json() };
	await response.body?.cancel();
	return rejected.includes(response.status)
		? { kind: 'rejected', status: response.status }
		: { kind: 'lost' };
}

/** Send exactly once. It never retries: only the receiver knows whether a lost command landed. */
export function sendCommand(settings: {
	rejected: readonly number[];
	accepted?: readonly number[];
}) {
	const statuses = moduleSettings('send-command', schema, settings);
	return async (send: () => Promise<Response>): Promise<CommandReply> => {
		try {
			return await reply(await send(), statuses);
		} catch {
			return { kind: 'lost' };
		}
	};
}
