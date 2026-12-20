// @harness-uid u_m4esa7yrv7
import { lstatSync, readFileSync } from 'node:fs';
import { arch, homedir, hostname, platform, userInfo } from 'node:os';
import { join } from 'node:path';

// The NUC is a web-only worker. Bind the Tracker profile to the local OS account
// and machine, never to a caller-supplied node name or a redirected HOME.
function trustedNucWebWorker(): boolean {
	if (platform() !== 'linux' || arch() !== 'x64' || process.env.GITHUB_ACTIONS === 'true')
		return false;
	const user = userInfo();
	return (
		user.username === 'harness' && user.homedir === homedir() && /^dcnuc3(?:\.|$)/i.test(hostname())
	);
}

/** Only the local machine profile identifies the render worker. A missing profile
 * permits the canonical MB2 hostname, but an invalid or conflicting profile never does. */
export function isUiPartTesterHost(primarySelected?: () => boolean): boolean {
	try {
		const path = join(homedir(), '.config', 'harness', 'tracker.json');
		const profile = lstatSync(path, { throwIfNoEntry: false });
		if (!profile) return /^harbor-mbp-2(?:\.|$)/i.test(hostname());
		if (!profile.isFile()) return false;
		const config: unknown = JSON.parse(readFileSync(path, 'utf8'));
		if (typeof config !== 'object' || !config || !('node' in config)) return false;
		if (config.node === 'daniel-primary-mbp') return admittedPrimary(primarySelected);
		return config.node === 'harbor-mbp-2' || (config.node === 'dcnuc3' && trustedNucWebWorker());
	} catch {
		return false;
	}
}

export async function canRunWebReview(partKey: string) {
	if (isUiPartTesterHost()) return true;
	if (!isUiPartTesterHost(() => true)) return false;
	const { primaryWebFallback } =
		await import('../../../../scripts/shared-checks/checkPrimaryDispatch');
	return primaryWebFallback(partKey, 'web-review', 'component', 2048);
}

function admittedPrimary(primarySelected?: () => boolean) {
	if (
		!primarySelected ||
		platform() !== 'darwin' ||
		process.env.GITHUB_ACTIONS === 'true' ||
		process.env.HARNESS_CHECK_ALLOW_LOCAL_E2E === '0' ||
		/^harbor-mbp-2(?:\.|$)/i.test(hostname())
	)
		return false;
	const user = userInfo();
	return user.username === 'danielfugere' && user.homedir === homedir() && primarySelected();
}
