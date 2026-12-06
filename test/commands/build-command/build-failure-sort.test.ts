import { describe, expect, test } from 'vitest';
import { sortFailure } from '../../../src/commands/development-tooling/build-command/buildFailureSort';
import type { FailureFacts } from '../../../src/commands/development-tooling/build-command/buildFailureSort.types';
import receipts from './fixtures/failure-receipts-5dec.json';

/**
 * The failures of the build receipts of 5 December 2026 as both computers kept them: the 30 newest
 * distinct failed parts, and two older real ones for the visual kind none of the 30 is.
 */
const rows = receipts as unknown as {
	item: string;
	part: string;
	beyondThe30?: true;
	facts: FailureFacts;
}[];

/** `<item prefix> <part>` -> `<rule> <kind> <action>`. */
const expected: Record<string, string> = {
	'maxmqw Form field list': 'Spent 8 plan escalate',
	'av2f8z Page header': 'Spent 8 plan escalate',
	'sbk6ze Schedule chip': 'Spent 8 plan escalate',
	'6y3r76 Date and time list': 'Spent 8 host rejudge',
	'6y3r76 Labeled form row': 'Spent 7 real escalate',
	'6y3r76 Form field list': 'Spent 3 tester rejudge',
	'6y3r76 Text input': 'Spent 3 tester rejudge',
	'7s8739 Sign-in helper text': 'Spent 8 host rejudge',
	'7s8739 Brand mark': 'Spent 7 real escalate',
	'1vsvq4 Dialog frame': 'Spent 5 contract escalate',
	'9f5y8p Running browsers list': 'Spent 6 oversized split',
	'9f5y8p Sidebar': 'Spent 8 host rejudge',
	'6ze785 Dialog frame': 'Spent 5 contract escalate',
	'9f5y8p Browser session list': 'Spent 6 oversized split',
	'g39g3g Dialog frame': 'Spent 5 contract escalate',
	'ybm50s Sidebar': 'Spent 8 host rejudge',
	'dm9z5b Status filter bar': 'Spent 8 plan escalate',
	'mz4a3j Labeled icon button': 'Spent 8 reuse variant-request',
	'rw1amk Content card frame': 'Spent 8 reuse variant-request',
	'8kxr0e Link list': 'Spent 7 real escalate',
	'327v4d Card frame': 'Spent 8 reuse variant-request',
	'sbk6ze Item row': 'Spent 8 plan escalate',
	'5aedth Page header': 'Spent 8 plan escalate',
	'jg08yk Touch ID confirm button': 'Spent 8 host rejudge',
	'2xmkbn Page header': 'Spent 8 host rejudge',
	'zb3x17 Page header': 'Spent 8 plan escalate',
	'tb76cv Page header': 'Spent 8 host rejudge',
	'a9hkre Sidebar': 'Spent 3 tester rejudge',
	'jzysds Page header': 'Spent 7 real escalate',
	'mqr1ez Page header': 'Spent 8 host rejudge',
	'j5byqt Main heading': 'Spent 4 visual adopt',
	'rx2vpc Touch ID confirm button': 'Spent 4 visual adopt'
};

const key = (row: (typeof rows)[number]) => `${row.item.slice(0, 6)} ${row.part}`;
const named = (name: string) => rows.find((row) => key(row) === name)!.facts;
const said = (facts: FailureFacts, used = false) => {
	const { rule, kind, action } = sortFailure(facts, used);
	return `${rule} ${kind} ${action}`;
};

describe('the sorting of the failures of 5 December', () => {
	test('covers the 30 real fails, each distinct', () => {
		const thirty = rows.filter((row) => !row.beyondThe30);
		expect(thirty).toHaveLength(30);
		expect(new Set(rows.map(key)).size).toBe(rows.length);
		expect(rows.map(key).sort()).toEqual(Object.keys(expected).sort());
	});

	test.each(rows.map((row) => [key(row), row.facts] as const))('%s', (name, facts) => {
		expect(said(facts)).toBe(expected[name]);
	});

	test('every Spent class from 3 to 8 and every action is met', () => {
		const all = rows.map((row) => sortFailure(row.facts));
		expect([...new Set(all.map((row) => row.rule))].sort()).toEqual(
			[3, 4, 5, 6, 7, 8].map((number) => `Spent ${number}`)
		);
		expect([...new Set(all.map((row) => row.action))].sort()).toEqual([
			...['adopt', 'escalate', 'rejudge', 'split', 'variant-request']
		]);
	});
});

describe('once the free rejudge is used', () => {
	test('a tester or host fault that stays is escalated, not judged for ever', () => {
		expect(said(named('6y3r76 Date and time list'), true)).toBe('Spent 8 host escalate');
		expect(said(named('a9hkre Sidebar'), true)).toBe('Spent 3 tester escalate');
		expect(sortFailure(named('a9hkre Sidebar'), true).why).toContain('did not clear it');
	});

	test('visual rows go on to the next kind', () => {
		expect(said(named('j5byqt Main heading'), true)).toBe('Spent 7 real escalate');
	});
});

describe('what no real failure of the day shows', () => {
	const judged = (detail: string) => ({
		...{ stage: 'tester' as const, actor: 'harness part tester', result: 'fail' as const },
		...{ cause: 'contract' as const, detail, minutes: 0, costUsd: 0 }
	});
	const coded = { ...judged('worker failed'), stage: 'code' as const, turns: 1 };
	const facts = (...stages: FailureFacts['stages']): FailureFacts => ({
		...{ kind: 'component', candidate: true, controls: [], stages }
	});

	test('two turns that failed on different rows are split (Spent 6)', () => {
		const two = (last: string) =>
			facts(
				coded,
				judged('judge ab12: e1 expected x'),
				coded,
				judged(`judge ab12: ${last} expected y`)
			);
		expect(said(two('e9'))).toBe('Spent 6 oversized split');
		expect(said(two('e1'))).toBe('Spent 7 real escalate');
	});

	test('a failure no rule names is left unsorted and escalated', () => {
		expect(said(facts(coded, judged('judge ab12: e1 expected x')))).toBe(
			'Spent 2 unsorted escalate'
		);
	});

	test('a differing reused component failing after 1 turn or free rejudge routes to variant-request', () => {
		const differs = { ...judged('existing component differs'), cause: 'differs' as const };
		expect(said(facts(differs, coded, judged('judge ab12: e1 expected x')))).toBe(
			'Spent 8 reuse variant-request'
		);
		expect(said(facts(differs, coded), true)).toBe('Spent 8 reuse variant-request');
	});
});
