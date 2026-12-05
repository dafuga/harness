// @harness-uid u_r7qgepnoax
import type { NativeTrackerAutolaunchFlags } from './nativeTrackerAutolaunchRequest.types';
import type { NativeTrackerRequest } from './nativeTrackerCli.types';

const autolaunchUsage =
	'usage: tracker autolaunch status|dry-run|pause|resume|clear-quota|allow-credits';
const creditsUsage =
	'usage: tracker autolaunch allow-credits codex --model <model> --until <ISO> --floor <credits> | allow-credits codex off';
const preferUsage =
	'usage: tracker autolaunch prefer claude|gemini --until <ISO> | prefer default | pause codex --until <ISO> | resume codex';

export function nativeTrackerAutolaunchRequest(
	[mode, ...rest]: string[],
	flags: NativeTrackerAutolaunchFlags = {}
): NativeTrackerRequest | undefined {
	const { until, model, floor } = flags;
	const end = typeof until === 'string' ? until : undefined;
	if (mode === 'allow-credits') return creditsRequest(rest, flags);
	if (model !== undefined || floor !== undefined) throw new TypeError(creditsUsage);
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

// Pausing Codex means launches go to Claude until then, not that work waits.
function codexRequest(mode: 'pause' | 'resume', rest: string[], until?: string) {
	const pause = mode === 'pause';
	if (rest.length || pause !== Boolean(until)) throw new TypeError(preferUsage);
	return preference(pause ? 'claude' : null, until);
}

function preference(provider: 'claude' | 'gemini' | null, until?: string): NativeTrackerRequest {
	return {
		method: 'POST',
		path: '/autolaunch/prefer',
		body: { provider, ...(until && { until }) }
	};
}

/** Codex alone has prepaid credits; `off` cancels the allowance. */
function creditsRequest(
	[provider, off, ...rest]: string[],
	flags: NativeTrackerAutolaunchFlags
): NativeTrackerRequest {
	const { model, until, floor } = flags;
	const given = [model, until, floor];
	const cancel = off === 'off' && given.every((flag) => flag === undefined);
	const grant = off === undefined && given.every((flag) => Boolean(flag));
	if (provider !== 'codex' || rest.length || !(cancel || grant)) throw new TypeError(creditsUsage);
	return {
		method: 'POST',
		path: '/autolaunch/allow-credits',
		body: cancel ? { provider, model: null } : { provider, model, until, floor: Number(floor) }
	};
}
