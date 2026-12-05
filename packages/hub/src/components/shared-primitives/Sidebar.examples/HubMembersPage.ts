// @harness-uid u_hfjbd7lkr5
import type { SidebarExample } from '../Sidebar.types';

export const HubMembersPage = {
	brand: 'Harness Hub',
	items: [
		{ label: 'Home', href: '/' },
		{ label: 'Tasks', href: '/tracker-overview' },
		{ label: 'Reminders', href: '/tracker-overview' },
		{ label: 'Lists', href: '/projects' },
		{ label: 'Agents', href: '/devices' },
		{ label: 'Projects', href: '/projects', active: true },
		{ label: 'Scheduled', href: '/tracker-overview' },
		{ label: 'Plans', href: '/projects' }
	],
	settings: { label: 'Settings', href: '/settings' },
	variant: 'hub-members-page'
} satisfies SidebarExample;
