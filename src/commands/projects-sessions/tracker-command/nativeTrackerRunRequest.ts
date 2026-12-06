// @harness-uid u_r7qgepnoax
import type { NativeTrackerRequest } from './nativeTrackerCli.types';

/** Requests about runs, models and session health. */
export function nativeTrackerRunRequest(
	command: string,
	words: string[],
	values: Record<string, string | boolean | undefined>
): NativeTrackerRequest | undefined {
	switch (command) {
		case 'stop':
			return stopRequest(words);
		case 'watchdog':
			return watchdogRequest(words, values);
		case 'runs':
			if (words.length) throw new TypeError('usage: tracker runs [--item ID] [--limit N]');
			return {
				method: 'GET',
				path: '/runs' + nativeTrackerQuery({ item: values.item, limit: values.limit })
			};
		case 'models':
			return modelsRequest(words, values);
		case 'pick':
			if (words.length !== 1) throw new TypeError('usage: tracker pick <id>');
			return { method: 'GET', path: '/items/' + encodeURIComponent(words[0]) + '/pick' };
		default:
			return undefined;
	}
}

function stopRequest(words: string[]): NativeTrackerRequest {
	if (words.length !== 1) throw new TypeError('usage: tracker stop <run|item>');
	return { method: 'POST', path: '/stop?target=' + encodeURIComponent(words[0]) };
}

function modelsRequest(
	words: string[],
	values: Record<string, string | boolean | undefined>
): NativeTrackerRequest {
	if (words.length === 1 && words[0] === 'report') return { method: 'GET', path: '/models/report' };
	if (words[0] === 'incident' && words.length >= 3) {
		const [, target, ...rest] = words;
		const summary = rest.join(' ').trim();
		if (target && summary) {
			return {
				method: 'POST',
				path: '/models/incident',
				body: { target, summary, ...(values.by ? { by: String(values.by) } : {}) }
			};
		}
	}
	throw new TypeError('usage: tracker models report | incident <run|item> "<what went wrong>"');
}

function watchdogRequest(
	[mode, ...trailing]: string[],
	{ item }: Record<string, string | boolean | undefined>
): NativeTrackerRequest {
	if (!trailing.length && mode === 'alerts' && !item)
		return { method: 'GET', path: '/watchdog/alerts' };
	if (!trailing.length && mode === 'dry-run')
		return { method: 'GET', path: '/watchdog/dry-run' + nativeTrackerQuery({ item }) };
	if (mode === 'ack' && !item && trailing.length === 1 && /^[a-f0-9]{24}$/i.test(trailing[0]))
		return {
			method: 'POST',
			path: '/watchdog/ack' + nativeTrackerQuery({ receipt: trailing[0].toLowerCase() })
		};
	throw new TypeError('usage: tracker watchdog alerts | ack <receipt> | dry-run [--item ID]');
}

export function nativeTrackerQuery(fields: Record<string, string | boolean | undefined>): string {
	const params = new URLSearchParams();
	for (const [key, value] of Object.entries(fields)) {
		if (value !== undefined && value !== false)
			params.set(key, value === true ? '1' : String(value));
	}
	return params.size ? '?' + params.toString() : '';
}
