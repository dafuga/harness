// @harness-uid u_ole2ddxvyb
import { deviceSignInLifetimeMs } from './trackerDeviceSignIn';
import type { DeviceLoginIntent, DeviceSignInPrompt } from './trackerDeviceSignIn.types';
import { runTrackerProviderDeviceLogin } from './runTrackerProviderDeviceLogin';
import { trackerProviderLogin } from './trackerProviderLogin';

type SignInAttempt = {
	waiting(prompt: DeviceSignInPrompt): void;
	finish(verified: boolean): void;
};

/** Do not start a second login from a repeated delivery or replace an active provider login. */
export function startTrackerProviderSignIn(
	now: () => number,
	accept: (intent: DeviceLoginIntent, expiresAt: string) => SignInAttempt | undefined,
	runners = { login: runTrackerProviderDeviceLogin, verify: trackerProviderLogin }
) {
	const seen = new Map<string, number>();
	return (intent: DeviceLoginIntent, signal: AbortSignal): boolean => {
		const at = now();
		for (const [id, expiry] of seen) if (expiry <= at) seen.delete(id);
		const expires = Date.parse(intent.expiresAt);
		if (expires <= at || signal.aborted || seen.size >= 64) return false;
		if (seen.has(intent.id)) return true;
		const attempt = accept(intent, new Date(at + 30_000).toISOString());
		if (!attempt) return false;
		seen.set(intent.id, expires);
		const lifetime = deviceSignInLifetimeMs - 30_000;
		const expiresAt = new Date(at + lifetime).toISOString();
		const deadline = AbortSignal.any([signal, AbortSignal.timeout(lifetime)]);
		void runAttempt(intent.provider, attempt, { expiresAt, deadline }, runners);
		return true;
	};
}

async function runAttempt(
	provider: DeviceLoginIntent['provider'],
	attempt: SignInAttempt,
	{ expiresAt, deadline }: { expiresAt: string; deadline: AbortSignal },
	{
		login,
		verify
	}: { login: typeof runTrackerProviderDeviceLogin; verify: typeof trackerProviderLogin }
) {
	const startup = new AbortController();
	const timer = setTimeout(() => startup.abort(), 30_000);
	let verified = false;
	try {
		const signal = AbortSignal.any([deadline, startup.signal]);
		const completed = await login(
			provider,
			expiresAt,
			(prompt) => {
				clearTimeout(timer);
				attempt.waiting(prompt);
			},
			signal
		);
		if (completed && !signal.aborted) verified = (await verify(provider)) === 'signed-in';
	} catch {
		// Status output and process errors may contain credential material.
	} finally {
		clearTimeout(timer);
		attempt.finish(verified && !deadline.aborted);
	}
}
