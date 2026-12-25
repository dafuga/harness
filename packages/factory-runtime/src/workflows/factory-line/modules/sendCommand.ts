// @harness-uid u_3irv65ruwq
import { z } from 'zod';
import { moduleSettings } from './moduleSettings';
import type { CommandReply } from './sendCommand.types';

const schema = z.strictObject({ rejected: z.array(z.int().min(400).max(499)) });

async function reply(response: Response, rejected: readonly number[]): Promise<CommandReply> {
	if (response.status === 200) return { kind: 'reply', data: await response.json() };
	await response.body?.cancel();
	return rejected.includes(response.status)
		? { kind: 'rejected', status: response.status }
		: { kind: 'lost' };
}

/** Send exactly once. It never retries: only the receiver knows whether a lost command landed. */
export function sendCommand(settings: { rejected: readonly number[] }) {
	const { rejected } = moduleSettings('send-command', schema, settings);
	return async (send: () => Promise<Response>): Promise<CommandReply> => {
		try {
			return await reply(await send(), rejected);
		} catch {
			return { kind: 'lost' };
		}
	};
}
