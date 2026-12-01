import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import {
	checkCap,
	checkText,
	contractPrompt,
	judgeRows,
	repairText
} from '../scripts/contract-pipeline/stepImplementPrompts';

const unit = 'cli.function.sum';
const directories: string[] = [];
afterEach(() => {
	for (const directory of directories.splice(0))
		rmSync(directory, { recursive: true, force: true });
});

const frozen = (caseId: string) => ({
	caseId,
	title: 'Row ' + caseId,
	evidence: { values: [1] },
	fixture: null
});
const withData = (caseId: string) => ({
	...frozen(caseId),
	invoke: { file: 'src/sum.ts', export: 'sum', args: ['MARKER-' + caseId], expect: { returns: 1 } }
});

/** A tester tasks directory: the unit's task with these rows, another unit's task and a report. */
function tasksDirectory(rows: object[]): string {
	const directory = mkdtempSync(join(tmpdir(), 'implement-prompts-'));
	directories.push(directory);
	const doc = (module: string, exampleTests: object[]) =>
		JSON.stringify({ module, instructions: 'Implement.\n' + JSON.stringify({ exampleTests }) });
	mkdirSync(join(directory, 'tasks'));
	writeFileSync(join(directory, 'tasks/t.1.json'), doc(unit, rows));
	writeFileSync(join(directory, 'tasks/t.2.json'), doc('cli.function.other', [withData('z')]));
	writeFileSync(join(directory, 'tasks/row-data.json'), JSON.stringify({ totals: {} }));
	return join(directory, 'tasks');
}

test('the judge’s rows are read from the tester tasks directory by caseId', () => {
	const tasks = tasksDirectory([withData('a'), withData('b'), { title: 'no id' }]);
	const rows = judgeRows(process.cwd(), tasks, unit);
	expect([...rows.keys()]).toEqual(['a', 'b']);
	expect(rows.get('a')).toEqual(withData('a'));
	expect(judgeRows(process.cwd(), tasks, 'cli.function.absent').size).toBe(0);
	expect(judgeRows(process.cwd(), join(tasks, 'nowhere'), unit).size).toBe(0);
	expect(judgeRows(process.cwd(), undefined, unit).size).toBe(0);
});

test('the first prompt shows each check as the judge’s row with its data, else the frozen row', () => {
	const judge = judgeRows(process.cwd(), tasksDirectory([withData('a'), withData('b')]), unit);
	const prompt = contractPrompt({
		unit,
		files: ['src/sum.ts'],
		contract: { responsibility: 'Adds.' },
		details: { rules: ['MARKER-RULE'], exampleTests: [frozen('a'), frozen('b'), frozen('c')] },
		judge,
		dependencies: [{ name: 'src/limit.ts', text: 'export const limit = 41;' }],
		omitted: ['src/large.ts']
	});
	expect(prompt).toContain("Contract checks (3; 2 as the judge's own row, any other as");
	expect(prompt).toContain('CHECK Row a #a\n' + JSON.stringify(withData('a')));
	expect(prompt).toContain('CHECK Row b #b\n' + JSON.stringify(withData('b')));
	expect(prompt).toContain('CHECK Row c #c\n' + JSON.stringify(frozen('c')));
	// The contract keeps its details; the checks are listed once, apart from it.
	const contract = JSON.parse(
		prompt.split('\n')[prompt.split('\n').indexOf('Contract (JSON):') + 1]
	);
	expect(contract).toEqual({
		unit,
		files: ['src/sum.ts'],
		contract: { responsibility: 'Adds.' },
		details: { rules: ['MARKER-RULE'] }
	});
	expect(prompt).toContain('Dependencies (read-only):\n--- src/limit.ts\nexport const limit = 41;');
	expect(prompt).toContain('Dependencies left out for size (not shown): src/large.ts');
	expect(prompt.match(/MARKER-a/g)).toHaveLength(1);
});

test('a check over the cap keeps its own fields and says how much tester data was cut', () => {
	const row = { ...frozen('a'), assert: 'MARKER-ASSERT', ssr: { props: 'x'.repeat(9_000) } };
	expect(checkText(withData('a'))).toBe(JSON.stringify(withData('a')));
	const shown = checkText(row);
	const data = 'ssr: ' + JSON.stringify(row.ssr);
	const stated = JSON.stringify({ ...frozen('a'), assert: 'MARKER-ASSERT' });
	expect(shown.startsWith(stated + '\nTESTER DATA [cut for size: the first ')).toBe(true);
	expect(shown).toContain(
		`the first ${checkCap - stated.length} of ${data.length} characters]:\nssr: {"props":"xxx`
	);
	expect(shown.length).toBeLessThan(checkCap + 100);
});

test('a repair shows each failed check as its judge has it and names what did not fit', () => {
	const judge = new Map([
		['a', withData('a')],
		['b', withData('b')]
	]);
	const failed = [
		{ name: 'Row a #a', body: JSON.stringify(frozen('a')), diagnostic: 'refused at assertion: 2' },
		{
			name: 'Row b #b',
			body: 'test("Row b #b", () => { FROZEN-TEST });',
			diagnostic: 'expected 1'
		},
		{ name: 'Row c #c', body: JSON.stringify(frozen('c')), diagnostic: 'd'.repeat(3_000) }
	];
	const text = repairText(failed, { judge, fallback: ['b'] }, 'ASSEMBLY-RESULT');
	const blocks = text.split('\n\n');
	expect(blocks[0]).toBe(
		'CHECK Row a #a\nCHECK AS THE JUDGE RUNS IT (the row with its tester data):\n' +
			JSON.stringify(withData('a')) +
			'\nRESULT:\nrefused at assertion: 2'
	);
	// The frozen test decided b, so that test is shown, not the tester's row.
	expect(blocks[1]).toBe(
		'CHECK Row b #b\nCHECK AS WRITTEN:\ntest("Row b #b", () => { FROZEN-TEST });\nRESULT:\nexpected 1'
	);
	expect(blocks[2]).toContain('CHECK AS WRITTEN:\n' + JSON.stringify(frozen('c')));
	expect(blocks[2]).toContain('[cut for size: the first 2000 of 3000 characters of this result]');
	expect(blocks[3]).toBe('WHOLE TEST FILE RESULT:\nASSEMBLY-RESULT');
	const long = Array.from({ length: 6 }, (_, index) => ({
		name: `Long ${index} #long-${index}`,
		body: 'b'.repeat(5_500),
		diagnostic: 'failed'
	}));
	const capped = repairText(long, { judge, fallback: [] });
	expect(capped.match(/^CHECK Long/gm)).toHaveLength(4);
	expect(capped).toContain(
		'NOT SHOWN FOR SIZE: 2 more failed checks: Long 4 #long-4; Long 5 #long-5'
	);
	expect(capped.length).toBeLessThan(24_200);
});
