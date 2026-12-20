import type {
	NotificationAction,
	NotificationAlertsInput,
	NotificationGroup,
	NotificationSourceKey,
	NotificationSummary,
	NotificationSummaryOptions
} from './NotificationsFactory.types';

const PRIORITY_ORDER: readonly NotificationSourceKey[] = [
	'vault',
	'tasks',
	'reminders',
	'machines'
];

const SOURCE_LABELS: Record<NotificationSourceKey, string> = {
	vault: 'Vault',
	tasks: 'Tasks',
	reminders: 'Reminders',
	machines: 'Computers'
};

const SOURCE_ACTIONS: Record<NotificationSourceKey, NotificationAction> = {
	vault: 'vault',
	tasks: 'tasks',
	reminders: 'reminders',
	machines: 'none'
};

function safeCount(value: unknown): number | null {
	return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function groupLabel(source: NotificationSourceKey, count: number): string {
	if (source === 'vault') return `${count} waiting in Vault`;
	if (source === 'tasks') return `${count} need you`;
	if (source === 'reminders') return `${count} ${count === 1 ? 'reminder' : 'reminders'} due`;
	return `Laptop overloaded ${count}`;
}

function rawCountFor(
	alerts: NonNullable<NotificationAlertsInput>,
	source: NotificationSourceKey
): unknown {
	if (source === 'vault') return alerts.vaultPending;
	if (source === 'tasks') return alerts.needsYou;
	if (source === 'reminders') return alerts.remindersDue;
	return alerts.overloaded;
}

/** @pure Returns human-readable text naming any offline or invalid notification sources. */
export function formatMissingSources(missing: readonly NotificationSourceKey[]): string {
	if (missing.length === 0) return '';
	const names = missing.map((source) => SOURCE_LABELS[source]);
	return `Unavailable: ${names.join(', ')}.`;
}

function readGroup(
	alerts: NonNullable<NotificationAlertsInput>,
	source: NotificationSourceKey
): { status: 'group'; group: NotificationGroup } | { status: 'missing' } | { status: 'empty' } {
	const raw = rawCountFor(alerts, source);
	// vaultPending is omitted when callers have no Vault count to attach.
	if (source === 'vault' && raw === undefined) return { status: 'empty' };
	const value = safeCount(raw);
	if (value === null) return { status: 'missing' };
	if (value === 0) return { status: 'empty' };
	return {
		status: 'group',
		group: {
			id: source,
			count: value,
			label: groupLabel(source, value),
			action: SOURCE_ACTIONS[source]
		}
	};
}

/**
 * @pure Orders Vault requests first, then work that needs you, reminders, and overloaded
 * computers, computing the bell count and flagging offline or invalid sources explicitly.
 */
export function summarizeNotifications(
	alerts: NotificationAlertsInput,
	options: NotificationSummaryOptions = {}
): NotificationSummary {
	const declaredMissing = new Set(options.missingSources ?? []);
	if (!alerts || typeof alerts !== 'object') {
		return {
			groups: [],
			count: 0,
			missing: PRIORITY_ORDER.filter((source) => declaredMissing.has(source)),
			unavailable: true
		};
	}

	const groups: NotificationGroup[] = [];
	const missing: NotificationSourceKey[] = [];
	let count = 0;

	for (const source of PRIORITY_ORDER) {
		if (declaredMissing.has(source)) {
			missing.push(source);
			continue;
		}
		const entry = readGroup(alerts, source);
		if (entry.status === 'missing') missing.push(source);
		if (entry.status !== 'group') continue;
		groups.push(entry.group);
		count += entry.group.count;
	}

	return { groups, count, missing, unavailable: false };
}

export type {
	NotificationAction,
	NotificationAlertsInput,
	NotificationGroup,
	NotificationSourceKey,
	NotificationSummary,
	NotificationSummaryOptions
} from './NotificationsFactory.types';
