/** Props accepted by HubScheduledPage. */
export interface HubScheduledPageProps {
	all?: () => void;
	tracker?: () => void;
	claude?: () => void;
	openChat?: () => void;
	openChat2?: () => void;
	openChat3?: () => void;
	openChat4?: () => void;
	morningSync?: string;
	reviewWork?: string;
	afternoonCheck?: string;
	weeklyNotes?: string;
	count4?: number;
}
