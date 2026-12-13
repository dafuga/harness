// @harness-uid u_kw7hf3onif
import type { DomainFactoryInput } from './domainFactoryInputs.types';

export const needsYouDomainFactoryInput: DomainFactoryInput = {
	domain: 'NeedsYou',
	factory: 'NeedsYouFactory',
	summary:
		'Lists open structured asks, presents tappable options, submits answers and reads the answer receipt.',
	consumers: ['packages/reports/src/built/pages/HubNeedsYouAnswerPage.svelte'],
	supersedes: ['NeedsYouAnswerFactory'],
	notes: ['Confirm-kind asks (deploy, money, secret) need confirmation before any answer is sent.'],
	steps: [
		{
			id: 'read-open-asks',
			port: 'asks',
			apiRequest: 'GET /api/hub-home',
			mock: 'fixture',
			label: 'List open asks from snapshot.openAsks, oldest first.',
			server: 'packages/hub/src/routes/api/hub-home/homePolicy.ts:serveHubHome',
			client: 'packages/hub/src/built/runtime/needsLiveRuntime.ts',
			inputs: ['snapshot'],
			outputs: ['asks']
		},
		{
			id: 'read-overview-asks',
			port: 'asks',
			apiRequest: 'GET /api/tracker-overview',
			mock: 'fixture',
			label: 'Read the tracker overview asks for the same open questions.',
			server:
				'packages/hub/src/routes/api/tracker-overview/trackerOverviewPolicy.ts:serveTrackerOverview',
			client: 'packages/hub/src/routes/tracker-overview/overviewClient.ts',
			inputs: ['overview'],
			outputs: ['asks']
		},
		{
			id: 'present-ask',
			port: 'ask',
			apiRequest: 'local only',
			mock: 'local-fake',
			label: 'Present ask title, question and two to four options; flag confirm kinds.',
			server: 'client derivation (no server call)',
			client: 'packages/reports/src/built/pages/HubNeedsYouAnswerPage.svelte',
			inputs: ['ask'],
			outputs: ['present']
		},
		{
			id: 'submit-answer',
			port: 'receipt',
			apiRequest: 'POST /api/hub-home/chat',
			mock: 'fixture',
			label:
				'Submit any 1-based option from the current 2 to 4 choices, or Other. Follow needsAnswerClient.ts. POST kind=answer with id=answerId, agentId, itemId, question. For a choice use its actual trimmed label as text and its option number. Require confirmed=true when the ask has deploy, money or secret confirmation. For Other use 1-2000 trimmed characters without option or confirmed. Never select by recommendation. Reject stale questions or out-of-range choices.',
			server: 'packages/hub/src/routes/api/hub-home/homePolicy.ts:browserChat',
			client: 'packages/hub/src/routes/api/hub-home/needsAnswerClient.ts',
			inputs: ['ask', 'choice', 'answerId'],
			outputs: ['answerRequest']
		},
		{
			id: 'read-answer-receipt',
			port: 'receipt',
			apiRequest: 'GET /api/hub-home/chat',
			mock: 'fixture',
			label: 'Read the chat receipt by id after an answer or message.',
			server: 'packages/hub/src/routes/api/hub-home/homePolicy.ts:browserChat',
			client: 'packages/hub/src/components/projects-sessions/hubHomeSource.svelte.ts',
			inputs: ['id'],
			outputs: ['receipt']
		}
	]
};

import { isDeepStrictEqual } from 'node:util';
export async function answerContractIssue(
	fn: (input: Record<string, unknown>) => Promise<unknown>
) {
	const options = ['First', 'Second', 'Last'].map((label, i) => ({
		label,
		effect: 'Effect ' + i,
		recommended: i === 1
	}));
	const data = { itemId: 'item123', agentId: 'agent1', question: 'Which layout?' };
	const ask = { ...data, options };
	const answerId = '3c2b495a-63bb-4d47-8977-716753fa71d4';
	const body = { kind: 'answer', id: answerId, ...data };
	const invoke = (choice: Record<string, unknown>, confirm?: string) =>
		fn(globalThis.structuredClone({ ask: confirm ? { ...ask, confirm } : ask, answerId, choice }));
	const mismatch =
		'Expected exact signed-in tracker answerRequest with id, itemId, agentId, question and selected text.';
	const matches = (value: unknown, pick: Record<string, unknown>) =>
		isDeepStrictEqual(value, {
			answerRequest: { method: 'POST', path: '/api/hub-home/chat', body: { ...body, ...pick } }
		});
	try {
		for (const [index, row] of options.entries()) {
			const option = index + 1;
			if (!matches(await invoke({ option }), { option, text: row.label })) return mismatch;
		}
		if (!matches(await invoke({ text: '  custom  ' }), { text: 'custom' })) return mismatch;
		for (const confirm of ['deploy', 'money', 'secret']) {
			const choice = { option: 3, confirmed: true };
			if (!matches(await invoke(choice, confirm), { ...choice, text: options[2].label }))
				return mismatch;
			const accepted = await invoke({ option: 1 }, confirm).then(
				() => true,
				() => false
			);
			if (accepted) return 'Reject unconfirmed answers for ' + confirm;
		}
		if (
			await invoke({ option: 4 }).then(
				() => true,
				() => false
			)
		)
			return 'Reject out-of-range answer options.';
	} catch {
		return mismatch;
	}
	return undefined;
}
