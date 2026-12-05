// @harness-uid u_r7qgepnoax
import type { NativeTrackerRequest } from './nativeTrackerCli.types';

export const informationCommands = new Set(['inform', 'read']);

/** Shares information on an item, or marks its shared information read. */
export function nativeTrackerInformationRequest(
	command: string,
	[first, ...rest]: string[]
): NativeTrackerRequest {
	if (!first) throw new TypeError(`usage: tracker ${command} <id>`);
	const id = '/items/' + encodeURIComponent(first);
	if (command === 'inform') {
		const text = rest.join(' ');
		if (!text) throw new TypeError('usage: tracker inform <id> <text...>');
		return { method: 'POST', path: id + '/inform', body: { text } };
	}
	if (rest.length) throw new TypeError('usage: tracker read <id>');
	return { method: 'POST', path: id + '/read' };
}
