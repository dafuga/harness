/** The bar variants: the default bar, the earlier page designs and the five page plans. */
export type PhoneTabBarVariant =
	| 'default'
	| 'private-browsers'
	| 'hub-agents'
	| 'hub-tasks'
	| 'tracker-reminders'
	| 'game-mechanics'
	| 'vault-entries';

export interface PhoneTabBarItem {
	label: string;
	count?: string;
	tone?: 'error' | 'primary' | 'warning';
	active?: boolean;
	/** When set, the tab renders a real link to this address; without it the tab stays a plain label. */
	href?: string;
}

export interface PhoneTabBarExample {
	variant?: PhoneTabBarVariant;
	items: PhoneTabBarItem[];
}
