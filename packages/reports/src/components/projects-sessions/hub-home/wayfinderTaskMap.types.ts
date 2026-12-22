export interface WayfinderTicket {
	id: string;
	title: string;
	/** Research, decision and so on. */
	type?: string;
	state: 'done' | 'work' | 'you' | 'wait' | 'ready';
	who?: string;
	/** What the agent is doing now, or the answer once decided. */
	note?: string;
	/** Titles of the tickets this one waits for. */
	after?: string[];
	question?: string;
	choices?: { label: string; effect?: string; recommended?: boolean }[];
}

export interface WayfinderTaskMapData {
	state: 'offer' | 'drawing' | 'draft' | 'on';
	destination?: string;
	tickets?: WayfinderTicket[];
	unclear?: string[];
	leftOut?: string[];
}

export interface WayfinderTaskMapActions {
	onStart?: () => void;
	onSkip?: () => void;
	onApprove?: () => void;
	onAskChanges?: () => void;
	onOpenPlan?: () => void;
	/** The ticket and the number of the choice, from 1. */
	onAnswer?: (ticketId: string, choice: number) => void;
}
