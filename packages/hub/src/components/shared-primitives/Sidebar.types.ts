// @harness-uid u_hfjbd7lkr5
/**
 * `default` is the shared sidebar; `vault-requests` draws the VaultRequestsPage sidebar;
 * `vault-request-review-dialog` draws the VaultRequestReviewDialog sidebar;
 * `hub-members-page` draws the HubMembersPage sidebar; `private-browsers-page` draws the
 * PrivateBrowsersPage sidebar (220x760 with a card-line border); `private-browser-viewer-page`
 * draws the PrivateBrowserViewerPage sidebar (220x800 on the same private rail);
 * `hub-browser-viewer-dialog` draws the HubBrowserViewerDialog sidebar (220x898 on the private rail).
 */
export type SidebarVariant =
	| 'default'
	| 'vault-requests'
	| 'vault-request-review-dialog'
	| 'hub-members-page'
	| 'private-browsers-page'
	| 'private-browser-viewer-page'
	| 'hub-browser-viewer-dialog';

export interface SidebarItem {
	label: string;
	href: string;
	count?: string;
	tone?: 'error' | 'primary';
	active?: boolean;
	onclick?: (event: MouseEvent) => void;
}

/** One page's sidebar props, as kept in the examples. */
export interface SidebarExample {
	brand: string;
	items: SidebarItem[];
	settings: SidebarItem;
	variant?: SidebarVariant;
}
