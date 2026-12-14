export interface ChiefOfStaffWidgetProps {
	computers?: { name: string; online: boolean }[];
	draft?: string;
	messages?: { id: string; time: string; author: string; text: string }[];
	close: () => void;
	onDraftChange: (text: string) => void;
	sendChiefMessage: (payload: { text: string }) => Promise<boolean | { ok: boolean }>;
}
