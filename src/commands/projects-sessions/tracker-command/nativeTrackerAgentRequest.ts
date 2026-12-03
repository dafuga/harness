// @harness-uid u_r7qgepnoax
import type {
	NativeTrackerAgentResponse,
	NativeTrackerAgentSummary,
	NativeTrackerAskValues,
	NativeTrackerRequest
} from './nativeTrackerCli.types';

export const nativeTrackerAgentUsage =
	'agent register <name> (--url <configured URL> | --cmd <configured command>) | agent list | agent rm <name>';

export function nativeTrackerAgentRequest(
	words: string[],
	values: NativeTrackerAskValues
): NativeTrackerRequest {
	const [action, name, ...extra] = words;
	const { url, cmd } = values;
	if (extra.length) throw usageError();
	if (action === 'register') return registerRequest(name, { url, cmd });
	if (url !== undefined || cmd !== undefined) throw usageError();
	if (action === 'list' && name === undefined) return { method: 'GET', path: '/agents' };
	if (action === 'rm' && name?.trim())
		return { method: 'DELETE', path: '/agents/' + encodeURIComponent(name.trim()) };
	throw usageError();
}

function registerRequest(
	name: string | undefined,
	{ url, cmd }: NativeTrackerAskValues
): NativeTrackerRequest {
	if (!name?.trim() || (url === undefined) === (cmd === undefined)) throw usageError();
	return { method: 'POST', path: '/agents', body: { name, url, cmd } };
}

function usageError() {
	return new TypeError(`usage: tracker ${nativeTrackerAgentUsage}`);
}

export function formatNativeTrackerAgent(
	words: string[],
	data: NativeTrackerAgentResponse
): string {
	if (Array.isArray(data)) return data.map(describeRegistration).join('\n') || '(no agents)';
	return 'ok' in data ? `removed ${words[1]?.trim()}` : `registered ${describeRegistration(data)}`;
}

function describeRegistration({ name, target }: NativeTrackerAgentSummary): string {
	return `${name} -> ${target}`;
}
