import { describe, expect, test } from 'vitest';
import {
	loadNeedsAnswerProps,
	loadNeedsListProps,
	NeedsLiveError,
	needsAnswerFieldProps,
	needsAnswerPath,
	needsAnswerProps,
	needsAnswerPropsFromPayload,
	needsAskFromOpenAsk,
	needsListProps,
	needsListPropsFromPayload
} from '../../../src/built/runtime/needsLiveRuntime';
import type { HomeOpenAsk } from '../../../src/built/runtime/needsLiveRuntime.types';
import type { HubAdapter } from '../../../src/built/runtime/hubAssemblyRuntime.types';
import { needsAnswerPath as clientNeedsAnswerPath } from '../../../src/routes/api/hub-home/needsAnswerClient';
import type { NeedsAsk } from '../../../src/routes/api/hub-home/needsAnswerClient.types';

// Released-ask fixtures shaped like HomeOpenAsk snapshot rows. Labels here are
// test data only; the runtime copies whatever the snapshot carries verbatim.

const ask: HomeOpenAsk = {
	itemId: 'item-1',
	agentId: 'agent-1',
	agentName: 'Release bot',
	title: 'Release build?',
	question: 'Ship the release now?',
	options: [
		{ label: 'Hold', effect: 'Wait for green checks.' },
		{ label: 'Ship now', effect: 'Publishes the build.', recommended: true },
		{ label: 'Ask first', effect: 'Opens a chat.' }
	],
	confirm: 'deploy',
	since: '2026-12-13T00:00:00.000Z'
};

const plainAsk: HomeOpenAsk = {
	...ask,
	itemId: 'item-2',
	confirm: undefined,
	options: [
		{ label: 'Yes', effect: 'Proceeds.' },
		{ label: 'No', effect: 'Stops here.' }
	]
};

function codeOf(fn: () => unknown): string {
	try {
		fn();
	} catch (error) {
		if (error instanceof NeedsLiveError) return error.code;
		throw error;
	}
	throw new Error('expected a NeedsLiveError');
}

describe('needs live runtime derivation', () => {
	test('list tile shows the released recommended choice only, verbatim', () => {
		expect(needsListProps([ask])).toEqual({
			asks: [
				{
					itemId: 'item-1',
					agentId: 'agent-1',
					title: 'Release build?',
					question: 'Ship the release now?',
					recommended: { label: 'Ship now', effect: 'Publishes the build.' },
					confirm: 'deploy'
				}
			]
		});
	});

	test('answer props order recommended first, keep numbers, append Other last', () => {
		const props = needsAnswerProps(ask);
		expect(props.options.map((row) => [row.number, row.label, row.recommended])).toEqual([
			[2, 'Ship now', true],
			[1, 'Hold', false],
			[3, 'Ask first', false]
		]);
		const field = needsAnswerFieldProps(props);
		expect(field.title).toBe('Release build?');
		expect(field.question).toBe('Ship the release now?');
		expect(field.confirm).toBe('deploy');
		expect(field.options[field.options.length - 1]).toEqual({
			kind: 'other',
			label: 'Other…',
			effect: 'Write a different answer.'
		});
		expect(field.options).toHaveLength(4);
	});

	test('ask without confirm or recommendation omits both instead of inventing them', () => {
		const props = needsAnswerProps(plainAsk);
		expect(props.confirm).toBeUndefined();
		expect(needsListProps([plainAsk]).asks[0]?.recommended).toBeNull();
	});

	test('malformed released asks fail closed', () => {
		const one = { ...ask, options: ask.options.slice(0, 1) };
		const five = { ...ask, options: [...ask.options, ...ask.options, ...ask.options].slice(0, 5) };
		const twoRec = {
			...ask,
			options: ask.options.map((option) => ({ ...option, recommended: true as const }))
		};
		const blank = { ...ask, options: [{ label: '  ', effect: 'x' }, ask.options[1]!] };
		const badConfirm = { ...ask, confirm: 'banana' } as unknown as HomeOpenAsk;
		const noQuestion = { ...ask, question: ' ' };
		for (const bad of [one, five, twoRec, blank, badConfirm, noQuestion])
			expect(codeOf(() => needsAnswerProps(bad))).toBe('INVALID_ASK');
	});
});
describe('needs live runtime payloads', () => {
	test('derived submission ask matches the needsapi NeedsAsk shape', () => {
		const derived: NeedsAsk = needsAskFromOpenAsk(ask);
		expect(derived).toEqual({
			itemId: 'item-1',
			agentId: 'agent-1',
			question: 'Ship the release now?',
			options: ask.options,
			confirm: 'deploy'
		});
		expect(needsAnswerPath).toBe(clientNeedsAnswerPath);
	});

	test('payload shapes: raw snapshot, granted read result, and ungranted refusal', () => {
		expect(needsListPropsFromPayload({ openAsks: [ask] }).asks).toHaveLength(1);
		const granted = { granted: true, snapshot: { openAsks: [ask, plainAsk] }, transient: false };
		expect(needsAnswerPropsFromPayload(granted, 'item-2').title).toBe('Release build?');
		expect(needsAnswerPropsFromPayload(granted).itemId).toBe('item-1');
		const denied = { granted: false, snapshot: null, transient: true };
		expect(codeOf(() => needsListPropsFromPayload(denied))).toBe('INVALID_SNAPSHOT');
		expect(codeOf(() => needsAnswerPropsFromPayload(granted, 'missing'))).toBe('ASK_NOT_FOUND');
		expect(needsListPropsFromPayload({ openAsks: [] })).toEqual({ asks: [] });
		expect(codeOf(() => needsAnswerPropsFromPayload({ openAsks: [] }))).toBe('ASK_NOT_FOUND');
	});
});
describe('needs live runtime loading', () => {
	test('older snapshots without openAsks derive only structured agent asks', () => {
		const snapshot = {
			agents: [
				{
					id: 'agent-1',
					name: 'Release bot',
					itemId: 'item-1',
					task: 'Release build?',
					question: 'Ship the release now?',
					options: ask.options,
					confirm: 'deploy',
					since: '2026-12-13T00:00:00.000Z'
				},
				{ id: 'agent-2', name: 'Chatty', itemId: 'item-9', task: 'Ping', question: 'Hi?' },
				{
					id: 'agent-3',
					name: 'Plain',
					itemId: 'item-3',
					task: 'Note',
					question: 'Options without a recommendation?',
					options: plainAsk.options
				}
			]
		};
		const props = needsListPropsFromPayload(snapshot);
		expect(props.asks.map((tile) => tile.itemId)).toEqual(['item-1']);
		expect(props.asks[0]).toMatchObject({ title: 'Release build?', confirm: 'deploy' });
	});

	test('load helpers read the live home snapshot through the adapter only', async () => {
		const calls: string[] = [];
		const adapter: HubAdapter = {
			request: async ({ method, path }) => {
				calls.push(`${method} ${path}`);
				return { granted: true, snapshot: { openAsks: [ask] }, transient: false };
			}
		};
		expect((await loadNeedsListProps(adapter)).asks).toHaveLength(1);
		expect((await loadNeedsAnswerProps(adapter, 'item-1')).question).toBe(ask.question);
		expect(calls).toEqual(['GET /api/hub-home', 'GET /api/hub-home']);
		const failing: HubAdapter = {
			request: async () => {
				throw new Error('offline');
			}
		};
		await expect(loadNeedsListProps(failing)).rejects.toMatchObject({ code: 'ADAPTER_ERROR' });
	});
});
