// @harness-uid u_hfjbd7lkr5
import type { SidebarExample } from '../Sidebar.types';

export const HubBrowserViewerDialog = {
	brand: 'Harness Hub',
	items: [
		{ label: 'Home', href: '/', active: true },
		{ label: 'Tasks', href: '/tracker-overview', count: '3', tone: 'error' },
		{ label: 'Reminders', href: '/tracker-overview', count: '2', tone: 'primary' },
		{ label: 'Agents', href: '/devices' },
		{ label: 'Projects', href: '/projects' },
		{ label: 'Scheduled', href: '/tracker-overview' },
		{ label: 'Plans', href: '/projects' }
	],
	settings: { label: 'Settings', href: '/settings' },
	variant: 'hub-browser-viewer-dialog'
} satisfies SidebarExample;
