// @harness-uid u_3br3x25v6q
import { z } from 'zod';
import {
	deviceSignInPrompt,
	deviceSignInProvider
} from '../../../utils/projects-sessions/trackerDeviceSignIn';
import { trackerProviderLogin } from '../../../utils/projects-sessions/trackerProviderLogin';
import type { TrackerNodeConfig } from '../../../services/projects-sessions/tracker-node-service/trackerNodeConfig.types';
import { readItemBody } from '../../../services/projects-sessions/tracker-local-api-service/trackerLocalItemMutation';
import { fetchNativeTracker } from './fetchNativeTracker';

export const trackerDeviceSignInUsage =
	'tracker device-login register (itemId, provider, expiry and approval prompt JSON on stdin) | tracker device-login verify <provider> <attempt>';

/** Pipe in the provider's user-facing prompt. Only the non-secret attempt identifier is printed. */
export async function runTrackerDeviceSignIn(
	args: string[],
	config: TrackerNodeConfig
): Promise<number> {
	try {
		const [action, name, attempt] = args;
		if (action === 'register' && args.length === 1 && !process.stdin.isTTY)
			return await register(config);
		if (action === 'verify' && args.length === 3) return await verify(config, name, attempt);
		return fail(trackerDeviceSignInUsage);
	} catch {
		return fail('Device sign-in request failed.');
	}
}

async function verify(config: TrackerNodeConfig, name: string, attempt: string) {
	const provider = deviceSignInProvider.safeParse(name).data;
	if (!provider || !z.uuid().safeParse(attempt).success) return fail(trackerDeviceSignInUsage);
	if ((await trackerProviderLogin(provider)) !== 'signed-in')
		return fail('The provider CLI has not confirmed sign-in.');
	const response = await send(config, 'verify', { provider, id: attempt });
	return response.ok ? 0 : fail('The device sign-in is missing or expired.');
}

async function register(config: TrackerNodeConfig) {
	const input = new Request('http://127.0.0.1', { method: 'POST', body: Bun.stdin.stream() });
	const prompt = deviceSignInPrompt.safeParse(await readItemBody(input, 2048)).data;
	if (!prompt) return fail('Expected a valid provider approval prompt on standard input.');
	const response = await send(config, 'register', prompt);
	const id = response.ok
		? z.object({ id: z.uuid() }).safeParse(await response.json()).data?.id
		: undefined;
	if (!id) return fail('Tracker refused the device sign-in.');
	console.log(id);
	return 0;
}

function send(config: TrackerNodeConfig, action: string, body: Record<string, unknown>) {
	return fetchNativeTracker(
		config,
		{ method: 'POST', path: '/device-sign-ins/' + action, body },
		'device-login'
	);
}

function fail(message: string): number {
	console.error(`tracker: ${message}`);
	return 1;
}
