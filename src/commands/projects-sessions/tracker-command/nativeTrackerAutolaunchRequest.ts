// @harness-uid u_r7qgepnoax
import type { NativeTrackerRequest } from './nativeTrackerCli.types';

const autolaunchUsage = 'usage: tracker autolaunch status|dry-run|pause|resume|clear-quota';
const preferUsage =
	'usage: tracker autolaunch prefer codex [--until <ISO>] | prefer claude --until <ISO> | prefer default | pause codex --until <ISO> | resume codex';

export function nativeTrackerAutolaunchRequest(
	[mode, ...rest]: string[],
	until?: string | boolean
): NativeTrackerRequest | undefined {
	if (until === true) throw new TypeError(preferUsage);
	const end = typeof until === 'string' ? until : undefined;
	if (mode === 'prefer') return preferRequest(rest, end);
	if (isCodexSwitch(mode, rest)) return codexRequest(mode, rest.slice(1), end);
	if (end !== undefined) throw new TypeError(preferUsage);
	return switchRequest(mode, rest);
}

function isCodexSwitch(mode: string, [target]: string[]): mode is 'pause' | 'resume' {
	return (mode === 'pause' || mode === 'resume') && target === 'codex';
}

function switchRequest(mode: string, rest: string[]): NativeTrackerRequest | undefined {
	if (mode === 'clear-quota') return clearQuotaRequest(rest);
	if (mode !== 'pause' && mode !== 'resume') return undefined;
	if (rest.length) throw new TypeError(autolaunchUsage);
	return { method: 'POST', path: '/autolaunch/' + mode };
}

function clearQuotaRequest([provider, ...trailing]: string[]): NativeTrackerRequest {
	if (trailing.length || (provider !== 'codex' && provider !== 'claude'))
		throw new TypeError('usage: tracker autolaunch clear-quota <codex|claude>');
	return { method: 'POST', path: '/autolaunch/clear-quota', body: { provider } };
}

function preferRequest([provider, ...rest]: string[], until?: string): NativeTrackerRequest {
	if (!rest.length && (provider === 'codex' || (provider === 'claude' && until)))
		return preference(provider, until);
	if (!rest.length && provider === 'default' && !until) return preference(null);
	throw new TypeError(preferUsage);
}

// Pausing Codex means launches go to Claude until then, not that work waits.
function codexRequest(mode: 'pause' | 'resume', rest: string[], until?: string) {
	const pause = mode === 'pause';
	if (rest.length || pause !== Boolean(until)) throw new TypeError(preferUsage);
	return preference(pause ? 'claude' : null, until);
}

function preference(provider: 'claude' | 'codex' | null, until?: string): NativeTrackerRequest {
	return {
		method: 'POST',
		path: '/autolaunch/prefer',
		body: { provider, ...(until && { until }) }
	};
}
