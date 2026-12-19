// @harness-uid u_zz4dkes2d5
import type { NativeTrackerItemDetail } from './nativeTrackerCli.types';

/** `tracker show` lines for the item's parent and Wayfinder map with its last ticket counts. */
export function formatNativeTrackerLinks(item: NativeTrackerItemDetail): string[] {
	const lines = item.parent ? [`  parent: ${item.parent}`] : [];
	if (!item.map) return lines;
	lines.push(`  map: ${item.map}`);
	const progress = item.mapProgress;
	if (!progress) return [...lines, '  map tickets: not read yet'];
	const counts =
		progress.done === null
			? 'not read yet'
			: `${progress.done} of ${progress.total} done · ${progress.working} working · ${progress.blocked} blocked (as of ${progress.checkedAt})`;
	const failed = progress.error ? `; last read failed ${progress.failedAt}: ${progress.error}` : '';
	return [...lines, `  map tickets: ${counts}${failed}`];
}
