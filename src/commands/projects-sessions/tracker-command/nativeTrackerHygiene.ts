// @harness-uid u_r7qgepnoax
import type { NativeTrackerRequest } from './nativeTrackerCli.types';

const trackerHygieneFields = new Map([
	['done', 'note'],
	['block', 'reason']
]);

/** A run closing or blocking its own item must report the tabs and windows it closed. */
export function requireTrackerHygiene(
	command: string,
	item: string,
	body: NativeTrackerRequest['body']
): void {
	const field = trackerHygieneFields.get(command);
	if (!field || !process.env.TRACKER_RUN_ID) return;
	const runItem = process.env.TRACKER_ITEM_ID ?? '';
	if (!runItem.startsWith(item.trim().toLowerCase())) return;
	const proof = body?.[field];
	const hygiene =
		/^[ \t]*hygiene:[ \t]+closed[ \t]+\d+[ \t]+tabs\/windows(?: I opened)?;[ \t]+left open:[ \t]+\S/im;
	if (typeof proof !== 'string' || !hygiene.test(proof))
		throw new TypeError(
			'close your unused tabs and windows, then include a separate line ' +
				'"hygiene: closed <N> tabs/windows I opened; left open: <none or what and why>" ' +
				(field === 'note' ? 'in --note.' : 'in the block reason.')
		);
}
