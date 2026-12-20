import type { PushQuietHours } from '../../../../../../src/utils/projects-sessions/webPushContract.types';
import { webPushContract } from '../../../../../../src/utils/projects-sessions/webPushContract';
import type { HubScopeStore } from './hubScope.types';

export type TaskPreferences = { split: boolean; layout: 'board' | 'list' };

const taskKey = (account: string) => 'harness.hub.taskPreferences.' + account;
const notificationKey = (account: string) => 'harness.hub.notificationPreferences.' + account;
const clockPattern = /^([01]\d|2[0-3]):[0-5]\d$/;
const digestModes = new Set(['off', '30m', 'daily']);

const deviceLabels: Record<'on' | 'off' | 'blocked' | 'install' | 'unsupported', string> = {
	on: 'Enabled on this device',
	off: 'Off on this device',
	blocked: 'Blocked in browser settings',
	install: 'Add to Home Screen to enable',
	unsupported: 'Unsupported on this browser'
};

function defaultNotifications(): { quiet: PushQuietHours; digest: 'off' | '30m' | 'daily' } {
	return { quiet: { ...webPushContract.defaultQuietHours }, digest: '30m' };
}

function isClockTime(value: unknown): value is string {
	return typeof value === 'string' && clockPattern.test(value);
}

function isDigestMode(value: unknown): value is 'off' | '30m' | 'daily' {
	return typeof value === 'string' && digestModes.has(value);
}

function readQuiet(raw: unknown): PushQuietHours {
	const fallback = webPushContract.defaultQuietHours;
	if (!raw || typeof raw !== 'object') return { ...fallback };
	const candidate = raw as Partial<PushQuietHours>;
	return {
		enabled: typeof candidate.enabled === 'boolean' ? candidate.enabled : fallback.enabled,
		start: isClockTime(candidate.start) ? candidate.start : fallback.start,
		end: isClockTime(candidate.end) ? candidate.end : fallback.end
	};
}

export function readTaskPreferences(account?: string, store?: HubScopeStore): TaskPreferences {
	const defaults: TaskPreferences = { split: true, layout: 'board' };
	if (!account) return defaults;
	try {
		const saved = JSON.parse((store ?? localStorage).getItem(taskKey(account)) ?? 'null');
		return {
			split: typeof saved?.split === 'boolean' ? saved.split : true,
			layout: saved?.layout === 'list' ? 'list' : 'board'
		};
	} catch {
		return defaults;
	}
}

export function saveTaskPreferences(
	account: string | undefined,
	value: TaskPreferences,
	store?: HubScopeStore
) {
	if (!account) return false;
	try {
		(store ?? localStorage).setItem(
			taskKey(account),
			JSON.stringify({ split: value.split, layout: value.layout })
		);
		return true;
	} catch {
		return false;
	}
}

export function readNotificationPreferences(
	account?: string,
	store?: HubScopeStore
): { quiet: PushQuietHours; digest: 'off' | '30m' | 'daily' } {
	const defaults = defaultNotifications();
	if (!account) return defaults;
	try {
		const saved = JSON.parse((store ?? localStorage).getItem(notificationKey(account)) ?? 'null');
		return {
			quiet: readQuiet(saved?.quiet),
			digest: isDigestMode(saved?.digest) ? saved.digest : defaults.digest
		};
	} catch {
		return defaults;
	}
}

function isValidQuiet(raw: PushQuietHours | undefined): raw is PushQuietHours {
	return (
		Boolean(raw) &&
		typeof raw?.enabled === 'boolean' &&
		isClockTime(raw.start) &&
		isClockTime(raw.end)
	);
}

export function saveNotificationPreferences(
	account: string | undefined,
	value: { quiet: PushQuietHours; digest: 'off' | '30m' | 'daily' },
	store?: HubScopeStore
): boolean {
	if (!account || !isValidQuiet(value?.quiet) || !isDigestMode(value.digest)) return false;
	try {
		const quiet = { enabled: value.quiet.enabled, start: value.quiet.start, end: value.quiet.end };
		(store ?? localStorage).setItem(
			notificationKey(account),
			JSON.stringify({ quiet, digest: value.digest })
		);
		return true;
	} catch {
		return false;
	}
}

export function formatQuietHoursSummary(quiet: PushQuietHours | null | undefined): string {
	if (!quiet || typeof quiet.enabled !== 'boolean') return 'Unavailable';
	if (!isClockTime(quiet.start) || !isClockTime(quiet.end)) return 'Unavailable';
	return quiet.enabled && quiet.start !== quiet.end
		? `Quiet ${quiet.start}–${quiet.end} Lisbon`
		: 'No quiet hours';
}

export function formatDigestSummary(digest: 'off' | '30m' | 'daily' | null | undefined): string {
	if (digest === 'off') return 'Off';
	if (digest === '30m') return 'Every 30 minutes';
	if (digest === 'daily') return 'Daily';
	return 'Unavailable';
}

export function formatDeviceNotificationStatus(
	device: 'on' | 'off' | 'blocked' | 'install' | 'unsupported' | null | undefined
): string {
	return device && device in deviceLabels ? deviceLabels[device] : 'Unavailable';
}

export function formatLinkedComputersStatus(
	computers: { total: number; online: number } | null | undefined
): string {
	if (!computers) return 'Unavailable';
	const { total, online } = computers;
	if (!Number.isInteger(total) || !Number.isInteger(online)) return 'Unavailable';
	if (total < 0 || online < 0 || online > total) return 'Unavailable';
	return total === 0 ? 'None linked' : `${total} linked (${online} online)`;
}
