import { expect, it, vi } from 'vitest';
import { decisionVisualEntries } from '../src/commands/development-tooling/factory-command/factoryUiVisualDecisions';
import {
	reviewedVisualEntry,
	visualChecklist
} from '../src/commands/development-tooling/factory-command/factoryRunUiChecklist';

vi.mock('../src/commands/development-tooling/factory-command/factoryUiVisualCatalog', async () => {
	const data =
		await import('../src/commands/development-tooling/factory-command/factoryUiVisualDecisions');
	return { reviewedVisualCatalog: data.decisionVisualEntries };
});

const pages = [
	{
		name: 'Vault',
		parts: ['vault-heading-controls', 'vault-requests', 'vault-chief', 'CardFrame']
	},
	{
		name: 'NeedsYouAnswer',
		parts: ['answer-page', 'question-context', 'answer-choices', 'CardFrame']
	}
];

it('contains only the two reviewed decision pages without example content or private paths', () => {
	expect(decisionVisualEntries.map((entry) => entry.name)).toEqual(pages.map((page) => page.name));
	expect(JSON.stringify(decisionVisualEntries)).not.toMatch(
		/Sign in to Mail|Link calendar|Approve the inbox design|Astra|Ember|Terra|Nova|\/Users\/|\/tmp\/|visual-fixture/i
	);
});

it.each(pages)(
	'projects only the judged $name component and reserves app checks',
	({ name, parts }) => {
		const entry = decisionVisualEntries.find((row) => row.name === name)!;
		expect(entry.rows.map((row) => row.part)).toEqual(parts);
		expect(reviewedVisualEntry({ ...entry, theme: 'dark', rows: [] })).toBe(entry);
		expect(entry.theme).toBe('light');
		for (const row of entry.rows) {
			const judge = {
				part: row.part,
				target: row.target,
				planSha256: entry.planSha256,
				appAcceptance: 'passed',
				componentChecks: ['injected']
			};
			expect(visualChecklist(entry, [judge])).toEqual({
				'visual checklist': {
					scope: 'isolated component',
					appAcceptance: 'unobserved',
					rows: [row]
				}
			});
			expect(() =>
				visualChecklist(entry, [
					{ ...judge, target: entry.rows.find((other) => other !== row)!.target }
				])
			).toThrow(/pinned checklist/);
			expect(row.appChecks.length).toBeGreaterThan(0);
		}
		const frame = entry.rows[3].componentChecks.join(' ');
		for (const field of ['heading', 'count', 'rows', 'title', 'dueLabel', 'sourceLabel', 'zero'])
			expect(frame).toContain(field);
	}
);

function checks(part: string) {
	return decisionVisualEntries
		.flatMap((entry) => entry.rows)
		.find((row) => row.part === part)!
		.componentChecks.join(' ');
}

it('limits Vault cards to supplied summaries and phone approval with one existing dock', () => {
	const requests = checks('vault-requests');
	for (const fragment of [
		'4/2/2',
		'agent',
		'task',
		'status',
		'Review',
		'unavailable',
		'phone',
		'no list form'
	])
		expect(requests).toContain(fragment);
	expect(checks('vault-heading-controls')).toContain(
		'Pending requests · Approval happens on your phone'
	);
	expect(checks('vault-chief')).toContain('Chief on phone');
});

it('limits choices to authorized data and keeps Other outside the list', () => {
	expect(checks('answer-page')).toContain('3/3/stacked');
	expect(checks('question-context')).toMatch(/Needs you.*project.*question.*summary/);
	const choices = checks('answer-choices');
	for (const fragment of [
		'Recommended',
		'keyboard',
		'Other',
		'separate answer dialog',
		'unavailable',
		'no list form'
	])
		expect(choices).toContain(fragment);
});
