// @harness-uid u_hfjbd7lkr5
import type { SidebarItem } from './Sidebar.types';
import { HubBrowserViewerDialog } from './Sidebar.examples/HubBrowserViewerDialog';
import { HubMembersPage } from './Sidebar.examples/HubMembersPage';
import { PrivateBrowserViewerPage } from './Sidebar.examples/PrivateBrowserViewerPage';
import { PrivateBrowsersPage } from './Sidebar.examples/PrivateBrowsersPage';
import { VaultRequestReviewDialog } from './Sidebar.examples/VaultRequestReviewDialog';
import { VaultRequestsPage } from './Sidebar.examples/VaultRequestsPage';

export const example: { brand: string; items: SidebarItem[]; settings: SidebarItem } = {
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
	settings: { label: 'Settings', href: '/settings' }
};

/** The VaultRequestsPage design: a 232x640 sidebar with a 10px dot logo and no brand text. */
export const examples = {
	VaultRequestReviewDialog,
	VaultRequestsPage,
	HubMembersPage,
	PrivateBrowsersPage,
	PrivateBrowserViewerPage,
	HubBrowserViewerDialog
};
