// @harness-uid u_vkhux6usgv
export interface CosTranscriptEntry {
	id: string;
	at: string;
	text: string;
	kind: 'daniel' | 'assistant' | 'system' | 'reset';
	messageId?: string;
}

export interface CosTranscriptSnapshot {
	connected: boolean;
	entries: CosTranscriptEntry[];
}
