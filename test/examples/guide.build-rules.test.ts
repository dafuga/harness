import { describe, expect, test } from 'vitest';
import { buildGuide } from '../../src/guides/development-tooling/build';
import { buildRulesGuide } from '../../src/guides/development-tooling/buildRules';
import { availableGuideTopics, findGuide } from '../../src/guides/development-tooling/guide';
import { sortFailure } from '../../src/commands/development-tooling/build-command/buildFailureSort';
import type { FailureFacts } from '../../src/commands/development-tooling/build-command/buildFailureSort.types';
import receipts from '../commands/build-command/fixtures/failure-receipts-5dec.json';
import { missingTokenBlock } from '../../src/commands/development-tooling/build-command/buildColourTokens';

const sections = ['Colours', 'Variants', 'Reuse', 'Spent', 'Writes', 'Ties'];
const label = /^([A-Z][a-z]+) (\d+)\. /;

/** The numbers each section's rules carry, in the order the guide lists them. */
function numbered() {
	const found = new Map<string, number[]>();
	for (const rule of buildRulesGuide.rules) {
		const [, section, number] = label.exec(rule) ?? [];
		found.set(section, [...(found.get(section) ?? []), Number(number)]);
	}
	return found;
}

describe('the build rules guide', () => {
	test('is found by harness info under its topic, spaced or dashed', () => {
		expect(availableGuideTopics()).toContain('build-rules');
		expect(findGuide('build-rules')).toBe(buildRulesGuide);
		expect(findGuide('Build Rules')).toBe(buildRulesGuide);
		expect(findGuide('build')).toBe(buildGuide);
	});

	test('labels every rule with its section and a number that counts up from 1', () => {
		const found = numbered();
		expect([...found.keys()]).toEqual(sections);
		for (const [section, numbers] of found)
			expect([section, numbers]).toEqual([section, numbers.map((_, index) => index + 1)]);
	});

	test('covers the five questions a batch stops on, and when to ask at all', () => {
		const text = buildRulesGuide.rules.join('\n');
		for (const said of [
			'--hx-color-<role>-<treatment>',
			'One additive prop on the canonical component',
			'new-shared',
			'page-specific',
			'Never a third turn on the same brief',
			'never a success',
			'Design wins',
			'Ask Daniel only when'
		])
			expect(text).toContain(said);
		expect(buildRulesGuide.steps[0]).toContain('decided by build-rules');
	});

	test('the build guide sends a stopped batch to it', () => {
		expect(buildGuide.rules.join('\n')).toContain('harness info build-rules');
	});
});

describe('checker hints name rules the guide has', () => {
	const has = (name: string) => buildRulesGuide.rules.some((rule) => rule.startsWith(`${name}. `));

	test('a failed part the build sorts', () => {
		const rows = receipts as unknown as { facts: FailureFacts }[];
		const cited = [...new Set(rows.map((row) => sortFailure(row.facts).rule))];
		expect(cited.length).toBeGreaterThan(4);
		for (const name of [...cited, 'Spent 2']) expect(has(name)).toBe(true);
		expect(buildRulesGuide.rules.find((rule) => rule.startsWith('Spent 8. '))).toContain(
			'0 coder turns'
		);
	});

	test('a colour no theme token has', () => {
		const colour = { use: 'border', colour: 'rgb(232, 154, 44)' };
		const parts = [{ colours: [colour] }];
		const refusal = missingTokenBlock({ parts } as never, 'HubBlockersPage');
		expect(refusal).toMatch(/\(harness info build-rules, Colours\)\.$/);
		expect(has('Colours 2')).toBe(true);
	});
});
