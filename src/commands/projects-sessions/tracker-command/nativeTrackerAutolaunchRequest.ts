// @harness-uid u_r7qgepnoax
import type { NativeTrackerRequest } from './nativeTrackerCli.types';

const autolaunchUsage = 'usage: tracker autolaunch status|dry-run|pause|resume|clear-quota';
const preferUsage =
	'usage: tracker autolaunch prefer claude|gemini --until <ISO> | prefer default | pause codex|claude --until <ISO> | resume codex|claude';

export function nativeTrackerAutolaunchRequest(
	[mode, ...rest]: string[],
	until?: string | boolean
): NativeTrackerRequest | undefined {
	const end = typeof until === 'string' ? until : undefined;
	if (mode === 'prefer') return preferRequest(rest, end);
	if (isProviderSwitch(mode, rest)) return providerSwitchRequest(mode, rest, end);
	if (end !== undefined) throw new TypeError(preferUsage);
	return switchRequest(mode, rest);
}

function isProviderSwitch(mode: string, [target]: string[]): mode is 'pause' | 'resume' {
	return (mode === 'pause' || mode === 'resume') && (target === 'codex' || target === 'claude');
}

function switchRequest(mode: string, rest: string[]): NativeTrackerRequest | undefined {
	if (mode === 'clear-quota') return clearQuotaRequest(rest);
	if (mode !== 'pause' && mode !== 'resume') return undefined;
	if (rest.length) throw new TypeError(autolaunchUsage);
	return { method: 'POST', path: '/autolaunch/' + mode };
}

function clearQuotaRequest([provider, ...trailing]: string[]): NativeTrackerRequest {
	if (
		trailing.length ||
		!['codex', 'claude', 'gemini', 'antigravity-claude-gpt'].includes(provider)
	)
		throw new TypeError(
			'usage: tracker autolaunch clear-quota <codex|claude|gemini|antigravity-claude-gpt>'
		);
	return { method: 'POST', path: '/autolaunch/clear-quota', body: { provider } };
}

function preferRequest([provider, ...rest]: string[], until?: string): NativeTrackerRequest {
	if (!rest.length && (provider === 'claude' || provider === 'gemini') && until)
		return preference(provider, until);
	if (!rest.length && provider === 'default' && !until) return preference(null);
	throw new TypeError(preferUsage);
}

// Pausing Codex redirects launches to Claude; pausing Claude holds Claude starts until resumed or expired.
function providerSwitchRequest(
	mode: 'pause' | 'resume',
	[target, ...rest]: string[],
	until?: string
) {
	const pause = mode === 'pause';
	if (rest.length || pause !== Boolean(until)) throw new TypeError(preferUsage);
	if (target === 'codex') return preference(pause ? 'claude' : null, until);
	return {
		method: 'POST' as const,
		path: '/autolaunch/' + mode,
		body: { provider: 'claude', ...(until && { until }) }
	};
}

function preference(provider: 'claude' | 'gemini' | null, until?: string): NativeTrackerRequest {
	return {
		method: 'POST',
		path: '/autolaunch/prefer',
		body: { provider, ...(until && { until }) }
	};
}
