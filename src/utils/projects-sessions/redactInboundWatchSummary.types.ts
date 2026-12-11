// @harness-uid u_pt7qqzvveg
export type TrackerWatchChannel = 'gmail' | 'messenger' | 'github' | 'slack' | 'telegram';

export interface InboundWatchRedactionInput {
	channel: TrackerWatchChannel;
	account?: string;
	sender: string;
	receivedAt: number;
	subject?: string;
	body: string;
	maxLength?: number;
}

export interface InboundWatchRedactionResult {
	summary: string;
	snippet: string;
	redactedCount: number;
	truncated: boolean;
}
