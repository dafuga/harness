// @harness-uid u_qyj44ivpkb
import type { HomeReadStamp } from '$reports/lib/projects-sessions/hub-home/homeReads.types';

/**
 * @pure Computers read the same synced Tracker, so their answers are never added together: the
 * one holding the newest change is shown whole, and finished work cannot return from one behind.
 */
export function freshestRead<T extends HomeReadStamp>(reads: T[]): T {
	return [...reads].sort(
		(a, b) =>
			Date.parse(b.changedAt) - Date.parse(a.changedAt) ||
			Date.parse(b.readAt) - Date.parse(a.readAt)
	)[0];
}
