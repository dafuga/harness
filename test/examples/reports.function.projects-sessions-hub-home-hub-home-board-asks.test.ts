import { test } from 'vitest';
import { askedCards } from '../../packages/reports/src/components/projects-sessions/hub-home/hubHomeBoardAsks';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

const row = (itemId: string, updatedAt = '2026-01-01T00:00:00Z') => ({
	key: itemId,
	itemId,
	title: itemId,
	state: 'blocked' as const,
	outcome: null,
	status: 'blocked' as const,
	stage: null,
	now: 'Waiting',
	owner: null,
	computer: null,
	model: null,
	startedAt: null,
	updatedAt
});

const ask = (itemId: string, since: string) => ({
	itemId,
	agentId: `agent-${itemId}`,
	agentName: `Agent ${itemId}`,
	title: `Ask ${itemId}`,
	question: `Choose for ${itemId}`,
	options: [{ label: 'Continue', effect: 'continue' }],
	since
});

const meta = (state: string) => ({
	unitId: 'reports.function.projects-sessions-hub-home-hub-home-board-asks',
	symbol: 'askedCards',
	state,
	evidence: 'examples-cases',
	file: `${state}.json`
});

test('Moves matching unfinished work to Needs you', () => {
	const cards = [
		{ column: 'blocked' as const, project: 'Agent matched', row: row('matched') },
		{ column: 'blocked' as const, project: 'Agent other', row: row('other') }
	];
	const asks = [ask('matched', '2026-01-02T00:00:00Z')];
	const result = askedCards(cards, asks);
	expect(
		result.map(({ row: card, column, ask: attached }) => ({
			key: card.key,
			column,
			ask: attached?.itemId ?? null
		}))
	).toEqual([
		{ key: 'matched', column: 'needs', ask: 'matched' },
		{ key: 'other', column: 'waiting', ask: null }
	]);
	recordExampleCases(meta('moves-matching-unfinished-work-to-needs-you'), [
		{ name: 'blocked card matches one ask', input: { cards, asks }, output: result }
	]);
});

test('Keeps a done card in Done', () => {
	const cards = [{ column: 'done' as const, project: 'Agent done', row: row('done') }];
	const asks = [ask('done', '2026-01-02T00:00:00Z')];
	const result = askedCards(cards, asks);
	// The done card stays in Done without the ask; the still-open ask gets its own For you card.
	expect(result).toHaveLength(2);
	expect(result[0]).toMatchObject({ column: 'needs', row: { key: 'ask:done' } });
	expect(result[0].ask?.itemId).toBe('done');
	expect(result[1]).toMatchObject({ column: 'done', row: { key: 'done' } });
	expect(result[1].ask).toBeUndefined();
	recordExampleCases(meta('keeps-a-done-card-in-done'), [
		{
			name: 'done card stays in Done and its open ask gets a separate card',
			input: { cards, asks },
			output: result
		}
	]);
});

test('Adds unlisted asks and orders them oldest first', () => {
	const cards = [{ column: 'todo' as const, project: 'Ordinary', row: row('ordinary') }];
	const asks = [ask('newer', '2026-01-03T00:00:00Z'), ask('older', '2026-01-01T00:00:00Z')];
	const result = askedCards(cards, asks);
	expect(result.map(({ row: card, column }) => [card.key, column])).toEqual([
		['ask:older', 'needs'],
		['ask:newer', 'needs'],
		['ordinary', 'todo']
	]);
	expect(result.slice(0, 2).map(({ ask: attached }) => attached?.itemId)).toEqual([
		'older',
		'newer'
	]);
	recordExampleCases(meta('adds-unlisted-asks-and-orders-them-oldest-first'), [
		{
			name: 'unlisted asks precede ordinary cards oldest first',
			input: { cards, asks },
			output: result
		}
	]);
});
