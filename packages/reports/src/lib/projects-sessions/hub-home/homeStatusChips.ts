import type {
	HomeBreakpoint,
	HomeFactoryOptions,
	HomeStatusChip,
	HomeSummaryTile,
	OverviewCounts
} from './HomeFactory.types';

export const HOME_BREAKPOINTS: readonly HomeBreakpoint[] = ['desktop', 'tablet', 'phone'];

export const HOME_TILE_DEFS: readonly {
	id: HomeSummaryTile['id'];
	key: keyof OverviewCounts;
	fallback: string;
	href: string;
	actionLabel: string;
	defaultTone: HomeSummaryTile['tone'];
}[] = [
	{
		id: 'needs-you',
		key: 'needsYou',
		fallback: 'need you',
		href: '/needs-you',
		actionLabel: 'Review now',
		defaultTone: 'attention'
	},
	{
		id: 'active-tasks',
		key: 'activeTasks',
		fallback: 'active tasks',
		href: '/tasks',
		actionLabel: 'View tasks',
		defaultTone: 'quiet'
	},
	{
		id: 'reminders',
		key: 'reminders',
		fallback: 'reminders',
		href: '/reminders',
		actionLabel: 'View reminders',
		defaultTone: 'quiet'
	},
	{
		id: 'projects',
		key: 'projects',
		fallback: 'projects',
		href: '/projects',
		actionLabel: 'View projects',
		defaultTone: 'quiet'
	},
	{
		id: 'agents',
		key: 'agents',
		fallback: 'agents',
		href: '/agents',
		actionLabel: 'View agents',
		defaultTone: 'quiet'
	}
];

function plural(count: number, one: string, many: string): string {
	return count === 1 ? `1 ${one}` : `${count} ${many}`;
}

/** @pure Formats a quiet or low-balance quota chip without account labels. */
export function buildHomeQuotaChip(
	quotaLeft: number | null | undefined,
	missingLabel = 'Quota unavailable'
): HomeStatusChip {
	if (typeof quotaLeft !== 'number' || !Number.isFinite(quotaLeft)) {
		const unavailable = missingLabel === 'Quota unavailable';
		return {
			id: 'quota',
			label: missingLabel,
			tone: 'quiet',
			state: unavailable ? 'unavailable' : 'within-quota'
		};
	}
	const rounded = Math.max(0, Math.min(100, Math.round(quotaLeft)));
	return {
		id: 'quota',
		label: `${rounded}% quota remaining`,
		tone: rounded < 20 ? 'attention' : 'quiet',
		state: rounded < 20 ? 'low' : 'within-quota',
		count: rounded
	};
}

/** @pure Builds count-derived status chips for HomeFactory. */
export function buildCountStatusChips(
	counts: OverviewCounts,
	options: HomeFactoryOptions
): HomeStatusChip[] {
	const chips: HomeStatusChip[] = [
		{ id: 'connection', label: 'Connected', tone: 'quiet', state: 'connected' },
		{
			id: 'sync',
			label: counts.activeTasks > 0 ? 'Syncing' : 'Up to date',
			tone: 'quiet',
			state: counts.activeTasks > 0 ? 'syncing' : 'up-to-date',
			count: counts.activeTasks
		},
		buildHomeQuotaChip(options.quotaLeft, 'Quota available')
	];
	if (counts.needsYou > 0) {
		chips.push({
			id: 'needs-you',
			label: counts.needsYou === 1 ? '1 needs you' : `${counts.needsYou} need you`,
			tone: 'attention',
			state: 'action-needed',
			count: counts.needsYou
		});
	}
	if (counts.reminders > 0) {
		chips.push({
			id: 'reminders',
			label: plural(counts.reminders, 'reminder', 'reminders'),
			tone: 'quiet',
			state: 'pending',
			count: counts.reminders
		});
	}
	if (counts.activeTasks > 0) {
		chips.push({
			id: 'active-tasks',
			label: plural(counts.activeTasks, 'active task', 'active tasks'),
			tone: 'quiet',
			state: 'active',
			count: counts.activeTasks
		});
	}
	if (counts.projects > 0 || counts.agents > 0) {
		chips.push({
			id: 'overview',
			label: `${counts.projects} projects · ${counts.agents} agents`,
			tone: 'quiet',
			state: 'summarized'
		});
	}
	return chips;
}
