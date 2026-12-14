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

const HIGH_IMPACT_KINDS = new Set<string>(['deploy', 'money', 'secret']);

export function createPreviewSubmitAnswerController(opts: {
	mode: 'live' | 'sample';
	fetchImpl: SubmitAnswerFetch;
	answeredItemIds?: Iterable<string>;
}) {
	const answered = new Set<string>(opts.answeredItemIds ?? []);
	const inFlight = new Set<string>();

	async function submit(req: PreviewSubmitAnswerRequest): Promise<PreviewSubmitAnswerResult> {
		const { ask, option, label, confirmed } = req;
		if (ask.status === 'answered' || answered.has(ask.itemId)) {
			return { ok: false, sent: false, mode: opts.mode, code: 'ALREADY_ANSWERED' };
		}
		if (inFlight.has(ask.itemId)) {
			return { ok: false, sent: false, mode: opts.mode, code: 'DUPLICATE_IN_FLIGHT' };
		}
		if (ask.confirmKind && HIGH_IMPACT_KINDS.has(ask.confirmKind) && confirmed !== true) {
			return { ok: false, sent: false, mode: opts.mode, code: 'CONFIRM_REQUIRED' };
		}

		const payload: Record<string, unknown> = {
			kind: 'answer',
			itemId: ask.itemId,
			agentId: ask.agentId,
			question: ask.question,
			option,
			text: label.trim(),
			...(confirmed === true ? { confirmed: true } : {})
		};

		if (opts.mode === 'sample') {
			answered.add(ask.itemId);
			return { ok: true, sent: false, mode: 'sample', payload };
		}

		inFlight.add(ask.itemId);
		try {
			const res = await opts.fetchImpl('/api/hub-home/chat', {
				method: 'POST',
				credentials: 'include',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(payload)
			});
			if (!res.ok) {
				return { ok: false, sent: true, mode: 'live', code: 'HTTP_ERROR', status: res.status, payload };
			}
			answered.add(ask.itemId);
			return { ok: true, sent: true, mode: 'live', status: res.status, payload };
		} finally {
			inFlight.delete(ask.itemId);
		}
	}

	return { submit, isAnswered: (itemId: string) => answered.has(itemId) };
}
