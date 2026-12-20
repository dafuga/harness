import { webPushContract } from '../../../../../../src/utils/projects-sessions/webPushContract';
import type { PushQuietHours } from '../../../../../../src/utils/projects-sessions/webPushContract.types';
import type { HubScopeStore } from './hubScope.types';
import type {
	AgentPreferences,
	DevicePushStatus,
	NotificationPreferences,
	SettingsAgentOption,
	SettingsOption,
	TaskPreferences
} from './SettingsFactory.types';

export type * from './SettingsFactory.types';

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const taskKey = (account: string) => 'harness.hub.taskPreferences.' + account;
const notificationKey = (account: string) => 'harness.hub.notificationPreferences.' + account;
const agentKey = (account: string) => 'harness.hub.agentPreferences.' + account;

const DEFAULT_TASK_PREFS: TaskPreferences = { split: true, layout: 'board' };
const DEFAULT_AGENT_PREFS: AgentPreferences = { defaultAgentId: null, defaultModel: null };

function defaultQuietHours(): PushQuietHours {
	return { ...webPushContract.defaultQuietHours };
}

function readJson(key: string, store?: HubScopeStore): Record<string, unknown> | null {
	try {
		const raw = (store ?? localStorage).getItem(key);
		const parsed: unknown = raw ? JSON.parse(raw) : null;
		return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
	} catch {
		return null;
	}
}

function writeJson(key: string, payload: unknown, store?: HubScopeStore): boolean {
	try {
		(store ?? localStorage).setItem(key, JSON.stringify(payload));
		return true;
	} catch {
		return false;
	}
}

const validTime = (value: unknown, fallback: string) =>
	typeof value === 'string' && TIME_PATTERN.test(value) ? value : fallback;
const cleanText = (value: unknown) =>
	typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;

/** @pure Reads account-scoped task preferences with safe defaults. */
export function readTaskPreferences(account?: string, store?: HubScopeStore): TaskPreferences {
	if (!account) return { ...DEFAULT_TASK_PREFS };
	const saved = readJson(taskKey(account), store);
	return {
		split: typeof saved?.split === 'boolean' ? saved.split : true,
		layout: saved?.layout === 'list' ? 'list' : 'board'
	};
}

/** Saves account-scoped task preferences; returns false when unavailable or blocked. */
export function saveTaskPreferences(
	account: string | undefined,
	value: TaskPreferences,
	store?: HubScopeStore
): boolean {
	if (!account) return false;
	return writeJson(taskKey(account), { split: value.split, layout: value.layout }, store);
}

/** @pure Reads validated account-scoped notification preferences (quiet hours + 30-min digest). */
export function readNotificationPreferences(
	account?: string,
	store?: HubScopeStore
): NotificationPreferences {
	const fallback = defaultQuietHours();
	if (!account) return { quiet: fallback, digest: false };
	const saved = readJson(notificationKey(account), store);
	const quiet =
		saved?.quiet && typeof saved.quiet === 'object'
			? (saved.quiet as Record<string, unknown>)
			: null;
	return {
		quiet: {
			enabled: typeof quiet?.enabled === 'boolean' ? quiet.enabled : fallback.enabled,
			start: validTime(quiet?.start, fallback.start),
			end: validTime(quiet?.end, fallback.end)
		},
		digest: saved?.digest === true
	};
}

/**
 * Saves validated account-scoped notification preferences on this device.
 * `/api/push` persists `quiet` only; `digest` stays device-local until server contract support lands.
 */
export function saveNotificationPreferences(
	account: string | undefined,
	value: NotificationPreferences,
	store?: HubScopeStore
): boolean {
	if (!account) return false;
	const fallback = defaultQuietHours();
	const quiet = {
		enabled: Boolean(value.quiet.enabled),
		start: validTime(value.quiet.start, fallback.start),
		end: validTime(value.quiet.end, fallback.end)
	};
	return writeJson(notificationKey(account), { quiet, digest: Boolean(value.digest) }, store);
}

/** @pure Reads account-scoped default agent and new-task model preferences. */
export function readAgentPreferences(account?: string, store?: HubScopeStore): AgentPreferences {
	if (!account) return { ...DEFAULT_AGENT_PREFS };
	const saved = readJson(agentKey(account), store);
	return {
		defaultAgentId: cleanText(saved?.defaultAgentId),
		defaultModel: cleanText(saved?.defaultModel)
	};
}

/** Saves account-scoped default agent and new-task model preferences on this device. */
export function saveAgentPreferences(
	account: string | undefined,
	value: AgentPreferences,
	store?: HubScopeStore
): boolean {
	if (!account) return false;
	const payload = {
		defaultAgentId: cleanText(value.defaultAgentId),
		defaultModel: cleanText(value.defaultModel)
	};
	return writeJson(agentKey(account), payload, store);
}

/** @pure Formats the prototype Settings subtitle from real account and device counts. */
export function formatSettingsSubtitle(accountName?: string, deviceCount?: number | null): string {
	const name = cleanText(accountName);
	let countText: string | null = null;
	if (typeof deviceCount === 'number' && Number.isFinite(deviceCount) && deviceCount >= 0) {
		countText = deviceCount === 1 ? '1 device' : `${Math.floor(deviceCount)} devices`;
	}
	if (name && countText) return `${name} · signed in on ${countText}`;
	if (name) return name;
	return countText ? `Signed in on ${countText}` : '';
}

/** @pure Formats the Quiet hours help text using the configured Lisbon window. */
export function formatQuietHoursHelp(quiet: PushQuietHours): string {
	const fallback = defaultQuietHours();
	return `Hold everything that can wait, ${validTime(quiet.start, fallback.start)} to ${validTime(quiet.end, fallback.end)} Lisbon.`;
}

/** @pure Maps push device status tokens to concise status labels. */
export function formatDeviceNotificationStatus(device?: DevicePushStatus | null): string {
	if (device === 'on') return 'On';
	if (device === 'off') return 'Off';
	if (device === 'blocked') return 'Blocked';
	if (device === 'install') return 'Install app';
	return 'Unavailable';
}

/** @pure Formats real linked computer counts for the Your computers row. */
export function formatLinkedComputersSummary(
	counts?: { total: number; online: number } | null
): { title: string; subtitle: string } | null {
	if (!counts || !Number.isFinite(counts.total) || counts.total < 0) return null;
	const total = Math.floor(counts.total);
	const rawOnline = Number.isFinite(counts.online) ? Math.floor(counts.online) : 0;
	const online = Math.max(0, Math.min(total, rawOnline));
	return {
		title: total === 1 ? '1 computer' : `${total} computers`,
		subtitle: `${online} online · ${total - online} offline`
	};
}

/** @pure Normalizes real agents into deduplicated selector options without fake rows. */
export function normalizeAgentOptions(
	agents?: readonly SettingsAgentOption[] | null
): SettingsOption[] {
	if (!Array.isArray(agents)) return [];
	const seen = new Set<string>();
	const options: SettingsOption[] = [];
	for (const agent of agents) {
		const value = cleanText(agent?.id);
		const label = cleanText(agent?.name);
		if (!value || !label || seen.has(value)) continue;
		seen.add(value);
		options.push({ value, label });
	}
	return options;
}

/** @pure Collects unique real model labels from explicit models and active agents. */
export function collectModelOptions(
	agents?: readonly SettingsAgentOption[] | null,
	explicitModels?: readonly string[] | null
): string[] {
	const seen = new Set<string>();
	for (const model of explicitModels ?? []) {
		const clean = cleanText(model);
		if (clean) seen.add(clean);
	}
	for (const agent of agents ?? []) {
		const clean = cleanText(agent?.model);
		if (clean) seen.add(clean);
	}
	return Array.from(seen);
}
