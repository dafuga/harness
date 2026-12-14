// @harness-uid u_m4esa7yrv7
import { lstatSync, readFileSync } from 'node:fs';
import { homedir, hostname } from 'node:os';
import { join } from 'node:path';

/** Only the local machine profile identifies the render worker. A missing profile
 * permits the canonical MB2 hostname, but an invalid or conflicting profile never does. */
export function isUiPartTesterHost(): boolean {
	try {
		const path = join(homedir(), '.config', 'harness', 'tracker.json');
		const profile = lstatSync(path, { throwIfNoEntry: false });
		if (!profile) return /^harbor-mbp-2(?:\.|$)/i.test(hostname());
		if (!profile.isFile()) return false;
		const config: unknown = JSON.parse(readFileSync(path, 'utf8'));
		return (
			typeof config === 'object' &&
			config !== null &&
			'node' in config &&
			config.node === 'harbor-mbp-2'
		);
	} catch {
		return false;
	}
}
