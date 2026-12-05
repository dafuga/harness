// @harness-uid u_hfjbd7lkr5
import type { SidebarExample } from '../Sidebar.types';

export const VaultRequestReviewDialog = {
	brand: 'Harness Hub',
	items: [
		{ label: 'Home', href: '/' },
		{ label: 'Tasks', href: '/tracker-overview' },
		{ label: 'Reminders', href: '/tracker-overview' },
		{ label: 'Agents', href: '/devices' },
		{ label: 'Projects', href: '/projects' },
		{ label: 'Scheduled', href: '/tracker-overview' },
		{ label: 'Plans', href: '/projects' }
	],
	settings: { label: 'Settings', href: '/settings' },
	variant: 'vault-request-review-dialog'
} satisfies SidebarExample;
