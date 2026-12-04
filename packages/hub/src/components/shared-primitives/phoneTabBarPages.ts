import type { PhoneTabBarExample, PhoneTabBarVariant } from './PhoneTabBar.types';

/** The bar's default example: Home is the current tab. */
export const defaultPhoneTabBarExample = {
	items: [
		{ label: 'Home', active: true },
		{ label: 'Tasks', count: '3', tone: 'error' },
		{ label: 'Reminders', count: '2', tone: 'primary' },
		{ label: 'Agents' },
		{ label: 'More' }
	]
} satisfies PhoneTabBarExample;

/**
 * Examples the tab bar exports by page name. Each follows its approved plan: the active item is the tab the
 * page is on. The GameMechanicsPage plan marks no tab as current, so none is active there.
 */
export const phoneTabBarExamples = {
	PrivateBrowsersPage: {
		variant: 'private-browsers',
		items: [
			{ label: 'Home' },
			{ label: 'Tasks' },
			{ label: 'Reminders' },
			{ label: 'Agents' },
			{ label: 'More', active: true }
		]
	},
	HubAgentsPage: {
		variant: 'hub-agents',
		items: [
			{ label: 'Home' },
			{ label: 'Tasks', count: '3', tone: 'error' },
			{ label: 'Reminders', count: '2', tone: 'warning' },
			{ label: 'Agents', active: true },
			{ label: 'More' }
		]
	},
	HubTasksPage: {
		variant: 'hub-tasks',
		items: [
			{ label: 'Home' },
			{ label: 'Tasks', count: '3', tone: 'error', active: true },
			{ label: 'Reminders', count: '2', tone: 'primary' },
			{ label: 'Agents' },
			{ label: 'More' }
		]
	},
	TrackerRemindersPage: {
		variant: 'tracker-reminders',
		items: [
			{ label: 'Home' },
			{ label: 'Tasks' },
			{ label: 'Reminders', active: true },
			{ label: 'Agents' },
			{ label: 'More' }
		]
	},
	GameMechanicsPage: {
		variant: 'game-mechanics',
		items: [
			{ label: 'Home', href: '#home' },
			{ label: 'Tasks', href: '#tasks' },
			{ label: 'Reminders', href: '#reminders' },
			{ label: 'Agents', href: '#agents' },
			{ label: 'More', href: '#more' }
		]
	},
	VaultEntriesPage: {
		variant: 'vault-entries',
		items: [
			{ label: 'Home' },
			{ label: 'Tasks' },
			{ label: 'Reminders' },
			{ label: 'Agents' },
			{ label: 'More', active: true }
		]
	}
} satisfies Record<string, PhoneTabBarExample>;

/** The bar class each page variant adds; its sizes and colours live in PhoneTabBarPageStyles. */
export const phoneTabBarPageClasses: Partial<Record<PhoneTabBarVariant, string>> = {
	'hub-tasks': 'phone-tab-bar-bar-ht',
	'tracker-reminders': 'phone-tab-bar-bar-tr',
	'game-mechanics': 'phone-tab-bar-bar-gm',
	'vault-entries': 'phone-tab-bar-bar-ve'
};
