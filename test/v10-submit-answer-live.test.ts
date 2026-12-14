import { describe, expect, test, vi } from 'vitest';
import {
	createPreviewSubmitAnswerController,
	type PreviewSubmitAnswerAsk,
	type SubmitAnswerFetch
} from '../src/commands/development-tooling/factory-command/v10SubmitAnswerGuard';

const baseAsk: PreviewSubmitAnswerAsk = {
	itemId: 'ask-42',
	agentId: 'agent-ops',
	question: 'Which branch should we target?',
	status: 'open',
	confirmKind: 'none'
};

describe('v10 SubmitAnswer live-mode controller (stubbed)', () => {
	test('sends exact payload (itemId, chosen option, text) to POST /api/hub-home/chat', async () => {
		const calls: Array<{ path: string; body: Record<string, unknown> }> = [];
		const fetchStub: SubmitAnswerFetch = async (path, init) => {
			calls.push({ path, body: JSON.parse(init.body) });
			return { ok: true, status: 200 };
		};
		const ctrl = createPreviewSubmitAnswerController({ mode: 'live', fetchImpl: fetchStub });
		const res = await ctrl.submit({ ask: baseAsk, option: 2, label: 'Ship to preview' });

		expect(res.ok).toBe(true);
		expect(res.sent).toBe(true);
		expect(calls).toHaveLength(1);
		expect(calls[0].path).toBe('/api/hub-home/chat');
		expect(calls[0].body).toEqual({
			kind: 'answer',
			itemId: 'ask-42',
			agentId: 'agent-ops',
			question: 'Which branch should we target?',
			option: 2,
			text: 'Ship to preview'
		});
	});

	test('refuses when the item is already answered (status or prior submission) and sends nothing', async () => {
		const fetchStub = vi.fn<SubmitAnswerFetch>(async () => ({ ok: true, status: 200 }));
		const ctrl = createPreviewSubmitAnswerController({ mode: 'live', fetchImpl: fetchStub });

		const alreadyClosed = await ctrl.submit({
			ask: { ...baseAsk, itemId: 'ask-closed', status: 'answered' },
			option: 1,
			label: 'Yes'
		});
		expect(alreadyClosed).toMatchObject({ ok: false, sent: false, code: 'ALREADY_ANSWERED' });
		expect(fetchStub).not.toHaveBeenCalled();

		const first = await ctrl.submit({ ask: baseAsk, option: 1, label: 'Yes' });
		expect(first.ok).toBe(true);
		const second = await ctrl.submit({ ask: baseAsk, option: 1, label: 'Yes' });
		expect(second).toMatchObject({ ok: false, sent: false, code: 'ALREADY_ANSWERED' });
		expect(fetchStub).toHaveBeenCalledTimes(1);
	});

	test('double click while in flight sends exactly once', async () => {
		let resolveFetch!: (val: { ok: boolean; status: number }) => void;
		const fetchStub = vi.fn<SubmitAnswerFetch>(
			() =>
				new Promise((resolve) => {
					resolveFetch = resolve;
				})
		);
		const ctrl = createPreviewSubmitAnswerController({ mode: 'live', fetchImpl: fetchStub });

		const p1 = ctrl.submit({ ask: baseAsk, option: 1, label: 'Proceed' });
		const p2 = ctrl.submit({ ask: baseAsk, option: 1, label: 'Proceed' });
		const r2 = await p2;
		expect(r2).toMatchObject({ ok: false, sent: false, code: 'DUPLICATE_IN_FLIGHT' });

		resolveFetch({ ok: true, status: 200 });
		const r1 = await p1;
		expect(r1.ok).toBe(true);
		expect(fetchStub).toHaveBeenCalledTimes(1);
	});

	test.each(['deploy', 'money', 'secret'] as const)(
		'high-impact %s ask refuses first step and sends only after second confirm step',
		async (kind) => {
			const calls: Array<Record<string, unknown>> = [];
			const fetchStub: SubmitAnswerFetch = async (_path, init) => {
				calls.push(JSON.parse(init.body));
				return { ok: true, status: 200 };
			};
			const ctrl = createPreviewSubmitAnswerController({ mode: 'live', fetchImpl: fetchStub });
			const highAsk: PreviewSubmitAnswerAsk = { ...baseAsk, itemId: `ask-${kind}`, confirmKind: kind };

			const firstTry = await ctrl.submit({ ask: highAsk, option: 1, label: 'Approve' });
			expect(firstTry).toMatchObject({ ok: false, sent: false, code: 'CONFIRM_REQUIRED' });
			expect(calls).toHaveLength(0);

			const confirmedTry = await ctrl.submit({
				ask: highAsk,
				option: 1,
				label: 'Approve',
				confirmed: true
			});
			expect(confirmedTry.ok).toBe(true);
			expect(confirmedTry.sent).toBe(true);
			expect(calls).toHaveLength(1);
			expect(calls[0]).toMatchObject({ itemId: `ask-${kind}`, option: 1, confirmed: true });
		}
	);

	test('sample mode answers locally and never sends a network request', async () => {
		const fetchStub = vi.fn<SubmitAnswerFetch>(async () => ({ ok: true, status: 200 }));
		const ctrl = createPreviewSubmitAnswerController({ mode: 'sample', fetchImpl: fetchStub });

		const res = await ctrl.submit({ ask: baseAsk, option: 2, label: 'Ship to preview' });
		expect(res.ok).toBe(true);
		expect(res.sent).toBe(false);
		expect(res.mode).toBe('sample');
		expect(fetchStub).not.toHaveBeenCalled();
	});
});
