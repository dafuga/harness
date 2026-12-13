/** Props accepted by HubSettingsPage. */
export interface HubSettingsPageProps {
	appearance?: () => void;
	manage?: () => void;
	open?: () => void;
	download?: () => void;
	lightMode?: string;
	value?: string;
	value2?: string;
	macApp?: string;
}
