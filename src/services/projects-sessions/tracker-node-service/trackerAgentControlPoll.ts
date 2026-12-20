// @harness-uid u_gvqtr5mdwv
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { TrackerSyncAuthService } from '../../networking-security/TrackerSyncAuthService';
import type { TrackerAgentControlOptions } from './trackerAgentControl.types';

const identity = z.string().refine((value) => !!value.trim());
export const agentControlCommand = z.strictObject({
	actor: identity,
	project: identity,
	requestId: identity,
	host: identity,
	run: z.union([z.int().positive(), identity]),
	itemId: identity,
	startedAt: z.int().positive(),
	action: z.enum(['pause', 'resume']),
	position: z.int().nonnegative()
});
const pending = agentControlCommand
	.extend({ status: z.literal('pending').optional() })
	.transform(({ status: _status, ...command }) => command);
const envelope = z.strictObject({ commands: z.array(z.unknown()), signature: z.string() });

/** Authenticate the complete wire batch before parsing or dropping pending status. */
export async function pollAgentControls(
	{ link, store }: TrackerAgentControlOptions,
	post: (route: string, body: object) => Promise<unknown>
) {
	const request = { nonce: randomUUID() };
	const { commands, signature } = envelope.parse(await post('poll', request));
	const signed = {
		method: 'RESPONSE',
		pathAndQuery: '/sync/agent-controls/poll',
		body: JSON.stringify([store.node, JSON.stringify(request), commands])
	};
	if (!new TrackerSyncAuthService(link.secret).verify(signed, signature, link.now?.()))
		throw new Error('Invalid Tracker control poll signature');
	return z.array(pending).parse(commands);
}
