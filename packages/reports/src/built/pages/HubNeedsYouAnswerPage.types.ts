/** Props accepted by HubNeedsYouAnswerPage. */
export interface HubNeedsYouAnswerPageProps {
	ask?: {
		id?: string;
		itemId: string;
		agentId?: string;
		title: string;
		question: string;
		options: readonly { label: string; effect?: string; recommended?: boolean }[];
		confirm: 'deploy' | 'money' | 'secret' | null;
		createdAt?: string;
		updatedAt?: string;
		syncedAt?: string;
	} | null;
	submitAnswer?: (payload: {
		itemId: string;
		option: number;
		confirmed?: true;
	}) => Promise<void> | void;
}
