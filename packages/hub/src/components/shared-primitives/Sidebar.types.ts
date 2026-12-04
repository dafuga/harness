export interface SidebarItem {
	label: string;
	href: string;
	count?: string;
	tone?: 'error' | 'primary';
	active?: boolean;
	onclick?: (event: MouseEvent) => void;
}
