import { lstatSync, readFileSync } from 'node:fs';
import { homedir, hostname } from 'node:os';
import { join } from 'node:path';

export const DEFAULT_UI_PART_HOST = 'remote-builder';
const HOST_TOKEN_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$/;

function validHostToken(value: unknown): string | undefined {
	return typeof value === 'string' && HOST_TOKEN_RE.test(value.trim()) ? value.trim() : undefined;
}

function readConfiguredHostFromDisk(): string | undefined {
	try {
		const hostCfg = join(homedir(), '.config', 'harness', 'ui-render-host.json');
		const st = lstatSync(hostCfg, { throwIfNoEntry: false });
		if (st?.isFile()) {
			const parsed = JSON.parse(readFileSync(hostCfg, 'utf8')) as { host?: unknown };
			const host = validHostToken(parsed?.host);
			if (host) return host;
		}
	} catch {
		/* fall through */
	}
	try {
		const trackerCfg = join(homedir(), '.config', 'harness', 'tracker.json');
		const st = lstatSync(trackerCfg, { throwIfNoEntry: false });
		if (st?.isFile()) {
			const parsed = JSON.parse(readFileSync(trackerCfg, 'utf8')) as { uiRenderHost?: unknown };
			const host = validHostToken(parsed?.uiRenderHost);
			if (host) return host;
		}
	} catch {
		/* fall through */
	}
	return undefined;
}

/** Resolve the configured remote UI render host (env -> local config -> neutral default). */
export function resolveUiPartTransportHost(
	env: Record<string, string | undefined> = process.env
): string {
	const fromEnv = validHostToken(env['HARNESS_UI_REMOTE_HOST']);
	if (fromEnv) return fromEnv;
	if (env['VITEST'] === 'true') return DEFAULT_UI_PART_HOST;
	return readConfiguredHostFromDisk() ?? DEFAULT_UI_PART_HOST;
}

/** Only the local machine profile identifies the render worker. A missing profile
 * permits the configured render hostname, but an invalid or conflicting profile never does. */
export function isUiPartTesterHost(
	env: Record<string, string | undefined> = process.env
): boolean {
	const expectedHost = resolveUiPartTransportHost(env);
	try {
		const path = join(homedir(), '.config', 'harness', 'tracker.json');
		const profile = lstatSync(path, { throwIfNoEntry: false });
		if (!profile) {
			const escaped = expectedHost.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
			return new RegExp(`^${escaped}(?:\\.|$)`, 'i').test(hostname());
		}
		if (!profile.isFile()) return false;
		const config: unknown = JSON.parse(readFileSync(path, 'utf8'));
		return (
			typeof config === 'object' &&
			config !== null &&
			'node' in config &&
			config.node === expectedHost
		);
	} catch {
		return false;
	}
}
