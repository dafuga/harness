export interface SampleFlowResult {
	flow: 'needs-you-answer' | 'chief-chat' | 'feedback';
	ok: boolean;
	writeRequests: string[];
	sampleNoticeFound: boolean;
	detail: string;
}

export interface SampleInteractionsReport {
	baseUrl: string;
	ok: boolean;
	totalWriteRequests: number;
	flows: SampleFlowResult[];
}
