// @harness-uid u_2gqbg52t3o
import type { BrowserTask } from '../../../../packages/remote/src/models/networking-security/RemoteBrowser.types';
import type { PrivateBrowserAgentAdapterConfig } from '../PrivateBrowserAgentAdapter.types';

/** Answers the encrypted browser's own routes, and refuses browser work while it is locked. */
export async function sessionReply(
	config: Pick<PrivateBrowserAgentAdapterConfig, 'profile' | 'gate' | 'viewers'>,
	{ method, url, task }: { method?: string; url?: string; task: BrowserTask }
): Promise<[status: number, body: object] | undefined> {
	const { profile, gate, viewers } = config;
	if (!profile || method !== 'POST') return undefined;
	switch (url) {
		case '/open':
			viewers?.begin(task);
			return openProfile(profile);
		case '/close': {
			// Never pull the browser away while Daniel is typing in it.
			if (['private', 'draining'].includes(gate.status())) {
				return [409, { error: 'Private entry in progress' }];
			}
			const saved = await profile.close();
			return [200, { saved, profile: await profile.status() }];
		}
		case '/person':
			return viewers && askPerson(viewers);
		default:
			return profile.unlocked() ? undefined : [409, { error: 'Browser locked' }];
	}
}

/** The phone decides. 202 means it has been asked. */
async function openProfile(
	profile: NonNullable<PrivateBrowserAgentAdapterConfig['profile']>
): Promise<[status: number, body: object]> {
	const waiting = await profile.open();
	return [waiting ? 202 : 409, { profile: await profile.status() }];
}

function askPerson({
	ask
}: NonNullable<PrivateBrowserAgentAdapterConfig['viewers']>): [status: number, body: object] {
	return ask() ? [202, { asked: true }] : [409, { error: 'Not possible now' }];
}
