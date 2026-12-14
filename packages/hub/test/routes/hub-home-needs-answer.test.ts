import { expect, test } from 'vitest';
import type { HomeChatInput } from '../../../reports/src/lib/projects-sessions/hub-home/hubHome.types';
import { serveHubHome } from '../../src/routes/api/hub-home/homePolicy';
import {
	buildOptionAnswer,
	buildOtherAnswer,
	hubNeedsAnswerAdapter,
	needsAnswerPath,
	readNeedsAnswerReceipt,
	recommendedOption,
	sendNeedsAnswer
} from '../../src/routes/api/hub-home/needsAnswerClient';
import type { NeedsAsk } from '../../src/routes/api/hub-home/needsAnswerClient.types';
import type { BrowserApi } from '../../src/utils/browserApi';
import { OTHER, overviewFixture } from '../support/trackerOverviewFixture';
import { agent, homeRequest, payload, sheets } from '../support/hubHomeFixture';

const ask: NeedsAsk = {
	itemId: agent.itemId,
	agentId: agent.id,
	question: agent.question,
	options: [
		{ label: 'Ship it', effect: 'Merges the change.', recommended: true },
		{ label: 'Wait until morning', effect: 'Holds until tomorrow.' },
		{ label: 'Ask Chief of Staff', effect: 'Opens a chat first.' }
	],
	confirm: 'deploy'
};
const fixedId = (id: string) => () => id;

test('builders derive the answer from the released ask, options and confirm warning', () => {
	const tap = buildOptionAnswer(
		ask,
		{ option: 2, confirmed: true },
		{ newId: fixedId('11111111-1111-4111-8111-111111111111') }
	);
	expect(tap).toEqual({
		id: '11111111-1111-4111-8111-111111111111',
		agentId: ask.agentId,
		itemId: ask.itemId,
		kind: 'answer',
		question: ask.question,
		text: 'Wait until morning',
		option: 2,
		confirmed: true
	});
	expect(recommendedOption(ask)?.label).toBe('Ship it');
	const other = buildOtherAnswer(ask, '  Hold for the morning release.  ', {
		newId: fixedId('22222222-2222-4222-8222-222222222222')
	});
	expect(other).toEqual({
		id: '22222222-2222-4222-8222-222222222222',
		agentId: ask.agentId,
		itemId: ask.itemId,
		kind: 'answer',
		question: ask.question,
		text: 'Hold for the morning release.'
	});
	expect('option' in other).toBe(false);
	expect('confirmed' in other).toBe(false);
});

test('builders refuse a bad ask, an unconfirmed confirm tap and empty other text', () => {
	expect(() => buildOptionAnswer(ask, { option: 1 })).toThrow(/confirm step/);
	expect(() =>
		buildOptionAnswer({ ...ask, options: ask.options.slice(0, 1) }, { option: 1, confirmed: true })
	).toThrow(/two to four/);
	expect(() =>
		buildOptionAnswer(
			{
				...ask,
				options: [
					...ask.options,
					{ label: 'Extra', effect: 'Too many.' },
					{ label: 'One more', effect: 'Too many.' }
				]
			},
			{ option: 1, confirmed: true }
		)
	).toThrow(/two to four/);
	expect(() =>
		buildOptionAnswer(
			{
				...ask,
				options: ask.options.map((option) => ({ ...option, recommended: true as const }))
			},
			{ option: 1, confirmed: true }
		)
	).toThrow(/at most one recommended/);
	expect(() => buildOptionAnswer(ask, { option: 4, confirmed: true })).toThrow(
		/not part of this ask/
	);
	expect(() => buildOptionAnswer(ask, { option: 0, confirmed: true })).toThrow(
		/not part of this ask/
	);
	expect(() =>
		buildOptionAnswer(
			{ ...ask, options: [{ label: ' ', effect: 'Blank.' }, ask.options[1]] },
			{ option: 1, confirmed: true }
		)
	).toThrow(/label is blank/);
	expect(() => buildOtherAnswer(ask, '   ')).toThrow(/other answer is empty/);
	expect(() => buildOtherAnswer(ask, 'x'.repeat(2001))).toThrow(/other answer is too long/);
	const plain: NeedsAsk = { ...ask, confirm: undefined };
	expect(buildOptionAnswer(plain, { option: 1 }).confirmed).toBeUndefined();
});

test('the client sends and polls through the signed-in api only', async () => {
	const calls: unknown[] = [];
	const api = {
		async get<T>(path: string, query?: { id: string }): Promise<T> {
			calls.push(['GET', path, query]);
			return { id: query?.id ?? '', status: 'queued' } as T;
		},
		async send<T>(method: string, path: string, body?: unknown): Promise<T> {
			calls.push([method, path, body]);
			return { id: (body as HomeChatInput).id, status: 'queued' } as T;
		}
	};
	const input = buildOptionAnswer(
		ask,
		{ option: 1, confirmed: true },
		{ newId: fixedId('99999999-9999-4999-8999-999999999999') }
	);
	expect(await sendNeedsAnswer(api, input)).toEqual({
		id: '99999999-9999-4999-8999-999999999999',
		status: 'queued'
	});
	expect(await readNeedsAnswerReceipt(api, '99999999-9999-4999-8999-999999999999')).toEqual({
		id: '99999999-9999-4999-8999-999999999999',
		status: 'queued'
	});
	expect(calls).toEqual([
		['POST', needsAnswerPath, input],
		['GET', needsAnswerPath, { id: '99999999-9999-4999-8999-999999999999' }]
	]);
	const adapter = hubNeedsAnswerAdapter(api as unknown as BrowserApi);
	expect(await adapter.request({ method: 'POST', path: needsAnswerPath, body: input })).toEqual({
		id: '99999999-9999-4999-8999-999999999999',
		status: 'queued'
	});
	await expect(
		adapter.request({ method: 'POST', path: '/api/elsewhere', body: input })
	).rejects.toThrow(/unsupported needs-answer/);
});

test('built answers queue once on the real route with an isolated store', async () => {
	const { db, close } = await sheets();
	try {
		const fixture = overviewFixture();
		const serve = (request: Request) => serveHubHome(request, { ...fixture.homeDeps(), db });
		const cookie = await fixture.browser();
		const bearer = await fixture.native();
		const otherCookie = await fixture.browser(OTHER);
		const askOther = { ...ask, itemId: `${ask.itemId}-other` };
		const published = {
			...payload,
			openAsks: [
				{
					itemId: ask.itemId,
					agentId: ask.agentId,
					agentName: agent.name,
					title: agent.task,
					question: ask.question,
					options: ask.options,
					confirm: ask.confirm,
					since: agent.since
				},
				{
					itemId: askOther.itemId,
					agentId: askOther.agentId,
					agentName: agent.name,
					title: agent.task,
					question: askOther.question,
					options: askOther.options,
					confirm: askOther.confirm,
					since: agent.since
				}
			]
		};
		expect((await serve(homeRequest('PUT', { bearer }, '', published))).status).toBe(200);
		const tap = buildOptionAnswer(
			ask,
			{ option: 1, confirmed: true },
			{ newId: fixedId('548e9822-86b2-4b55-9a7f-beedac7525b8') }
		);
		const unconfirmed: HomeChatInput = { ...tap, id: '648e9822-86b2-4b55-9a7f-beedac7525b8' };
		delete unconfirmed.confirmed;
		expect(
			await (await serve(homeRequest('POST', { cookie }, '/chat', unconfirmed))).json()
		).toMatchObject({
			status: 'refused'
		});
		expect((await serve(homeRequest('POST', { cookie }, '/chat', tap))).status).toBe(202);
		// Idempotent replay: the same id queues nothing twice.
		expect((await serve(homeRequest('POST', { cookie }, '/chat', tap))).status).toBe(202);
		const written = buildOtherAnswer(askOther, 'Hold for the morning release.', {
			newId: fixedId('748e9822-86b2-4b55-9a7f-beedac7525b8'),
			confirmed: true
		});
		expect((await serve(homeRequest('POST', { cookie }, '/chat', written))).status).toBe(202);
		const stale: HomeChatInput = {
			...written,
			id: '848e9822-86b2-4b55-9a7f-beedac7525b8',
			question: 'An earlier question'
		};
		expect(
			await (await serve(homeRequest('POST', { cookie }, '/chat', stale))).json()
		).toMatchObject({
			status: 'refused'
		});
		expect(
			(await serve(homeRequest('POST', { cookie: otherCookie }, '/chat', written))).status
		).toBe(404);
		const claimed = await serve(homeRequest('PUT', { bearer }, '', published));
		const { messages } = (await claimed.json()) as { messages: HomeChatInput[] };
		expect(messages.map((entry) => entry.id).sort()).toEqual([tap.id, written.id].sort());
		const receipt = await serve(homeRequest('GET', { cookie }, `/chat?id=${tap.id}`));
		expect(await receipt.json()).toMatchObject({ id: tap.id, status: 'queued' });
	} finally {
		await close();
	}
});
