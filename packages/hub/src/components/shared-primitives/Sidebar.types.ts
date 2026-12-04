// @harness-uid u_hfjbd7lkr5
/** `default` is the shared sidebar; `vault-requests` draws the VaultRequestsPage sidebar. */
export type SidebarVariant = 'default' | 'vault-requests';

export interface SidebarItem {
	label: string;
	href: string;
	count?: string;
	tone?: 'error' | 'primary';
	active?: boolean;
	onclick?: (event: MouseEvent) => void;
}
