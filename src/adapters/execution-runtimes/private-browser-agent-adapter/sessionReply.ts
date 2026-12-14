// @harness-uid u_2gqbg52t3o
import type { PrivateBrowserAgentAdapterConfig } from '../PrivateBrowserAgentAdapter.types';

/** Answers the encrypted browser's own routes, and refuses browser work while it is locked. */
export async function sessionReply(
	config: Pick<PrivateBrowserAgentAdapterConfig, 'profile' | 'gate'>,
	method: string | undefined,
	url: string | undefined
): Promise<[status: number, body: object] | undefined> {
	const { profile, gate } = config;
	if (!profile || method !== 'POST') return undefined;
	switch (url) {
		case '/open': {
			// The phone decides. 202 means it has been asked.
			const waiting = await profile.open();
			return [waiting ? 202 : 409, { profile: await profile.status() }];
		}
		case '/close': {
			// Never pull the browser away while Daniel is typing in it.
			if (['private', 'draining'].includes(gate.status())) {
				return [409, { error: 'Private entry in progress' }];
			}
			const saved = await profile.close();
			return [200, { saved, profile: await profile.status() }];
		}
		default:
			return profile.unlocked() ? undefined : [409, { error: 'Browser locked' }];
	}
}
