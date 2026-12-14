export type HighImpactKind = 'deploy' | 'money' | 'secret';

export interface PreviewSubmitAnswerAsk {
	itemId: string;
	agentId: string;
	question: string;
	status?: string;
	confirmKind?: HighImpactKind | 'none' | null;
}

export interface PreviewSubmitAnswerRequest {
	ask: PreviewSubmitAnswerAsk;
	option: number;
	label: string;
	confirmed?: boolean;
}

export interface PreviewSubmitAnswerResult {
	ok: boolean;
	sent: boolean;
	mode: 'live' | 'sample';
	code?: 'ALREADY_ANSWERED' | 'DUPLICATE_IN_FLIGHT' | 'CONFIRM_REQUIRED' | 'HTTP_ERROR';
	status?: number;
	payload?: Record<string, unknown>;
}

export type SubmitAnswerFetch = (
	path: string,
	init: { method: 'POST'; credentials: 'include'; headers: Record<string, string>; body: string }
) => Promise<{ ok: boolean; status: number }>;
