/** Props accepted by HubVaultPage. */
export interface HubVaultPageProps {
	pending?: () => void;
	history?: () => void;
	review?: () => void;
	review2?: () => void;
	review3?: () => void;
	review4?: () => void;
	signInToMail?: string;
	linkCalendar?: string;
	readTaskBoard?: string;
	exportServiceLog?: string;
}
