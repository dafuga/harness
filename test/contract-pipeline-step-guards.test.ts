import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import type { StepCase } from '../scripts/contract-pipeline/stepAssemble';
import { cleanDiagnostic, readReport } from '../scripts/contract-pipeline/stepCheck';
import { dependencySources } from '../scripts/contract-pipeline/stepContext';
import {
	bodyProblem,
	printedOutput,
	stripObservations
} from '../scripts/contract-pipeline/stepGuards';

const node: StepCase = { name: 'row', comment: '', browser: false, evidence: null };
const browser: StepCase = { ...node, browser: true };
const directories: string[] = [];

afterEach(async () => {
	for (const directory of directories.splice(0))
		await rm(directory, { recursive: true, force: true });
});

it('refuses a row body for exact faults before a run is spent on it', () => {
	expect(bodyProblem('const x = add(1, 2);', node)).toContain('no expect(');
	expect(bodyProblem('expect(html.match(/<hx-header[^>]*>/)).toBe(1);', node)).toContain(
		'hx-header is <header>'
	);
	expect(bodyProblem('expect(await page.locator("hx-li").count()).toBe(2);', browser)).toContain(
		'native tags only'
	);
	expect(bodyProblem('await expect(link).toHaveAttribute("href", "/r");', browser)).toContain(
		'Read the value first'
	);
	expect(bodyProblem('test("inner", () => { expect(1).toBe(1); });', node)).toContain(
		'test(...) wrapper'
	);
	expect(bodyProblem('await browserCase(async () => { expect(1).toBe(1); });', node)).toContain(
		'runs in Node'
	);
	expect(bodyProblem('expect(html.includes(\'class="hx-search"\')).toBe(true);', node)).toBe(
		undefined
	);
});

it('refuses an error class borrowed from the caught error unless its name is pinned', () => {
	const thrown: StepCase = {
		...node,
		evidence: { lane: 'node', values: [], throws: { className: 'ReadFailure', message: 'no' } }
	};
	const borrowed =
		'const ReadFailure = (caught as Error).constructor as never;\n' +
		'await expectContractError(() => read(), ReadFailure, "no");';
	expect(bodyProblem(borrowed, thrown)).toContain('class is not proven');
	const pinned = 'expect((caught as Error).name).toBe("ReadFailure");\n' + borrowed;
	expect(bodyProblem(pinned, thrown)).toBe(undefined);
	expect(bodyProblem('await expectContractError(() => read(), ReadFailure, "no");', thrown)).toBe(
		undefined
	);
});

it('refuses shapes that pass without proving the row', () => {
	const empty: StepCase = { ...node, evidence: { lane: 'node', values: [''], throws: null } };
	expect(bodyProblem('const v = found?.[1] ?? "";\nexpect(v).toBe("");', empty)).toContain(
		'falls back to ""'
	);
	expect(bodyProblem('const v = found?.[1] ?? "";\nexpect(v).toBe("a");', node)).toBe(undefined);
	const filler = 'expect(a.resume).toBe(null);\n'.repeat(3);
	expect(bodyProblem(filler, node)).toContain('repeated');
	expect(bodyProblem('const bound = read();\nexpect(shown).toBe("b");', node)).toContain(
		'`bound` is computed and never used'
	);
});

it('refuses a second mount in one row and allows a live prop change', () => {
	const again =
		'await mount("src/A.svelte", { open: true });\nawait mount("src/A.svelte", { open: false });';
	expect(bodyProblem(again + '\nexpect(await count(page)).toBe(0);', browser)).toContain(
		'mounts twice'
	);
	const live =
		'await mount("src/A.svelte", { open: true });\n' +
		'expect(await page.locator("dialog").count()).toBe(1);\n' +
		'await page.evaluate(() => (globalThis as any).contractSetProp("open", false));\n' +
		'expect(await page.locator("dialog").count()).toBe(0);';
	expect(bodyProblem(live, browser)).toBe(undefined);
});

it('returns what a body printed and removes the print once the row passed', () => {
	const output = [
		' RUN  v3',
		'stdout | generated.case-1.step.test.ts > row',
		'OBSERVED <header class="top with-activity">',
		'',
		' FAIL  generated.case-1.step.test.ts'
	].join('\n');
	expect(printedOutput(output)).toBe('OBSERVED <header class="top with-activity">');
	const failed = {
		testResults: [
			{
				assertionResults: [
					{ status: 'failed', fullName: 'row', failureMessages: ['AssertionError: expected'] }
				]
			}
		]
	};
	expect(readReport(failed, output, '/repo').diagnostic).toBe(
		'AssertionError: expected\nPrinted by the body:\nOBSERVED <header class="top with-activity">'
	);
	expect(
		stripObservations(
			'const html = renderIt();\nconsole.log("OBSERVED", html);\nexpect(html).toBe("x");'
		)
	).toBe('const html = renderIt();\nexpect(html).toBe("x");');
});

it('says a timed out row waited on a promise that never settled', () => {
	const text = cleanDiagnostic(
		'Error: STACK_TRACE_ERROR\n    at /repo/a.step.test.ts:50:1',
		'/repo'
	);
	expect(text).toContain('timed out after 5 seconds');
	expect(text).toContain('a.step.test.ts:50:1');
});

it('adds the files a module imports and looks through a forwarding index', async () => {
	const cwd = await mkdtemp(join(tmpdir(), 'step-context-'));
	directories.push(cwd);
	await mkdir(join(cwd, 'src/utils'), { recursive: true });
	const route = "import { patterns } from './index';\nexport const path = '/pair/offer';\n";
	const identity = 'export const patterns = { hostId: /^[a-f0-9]{8}$/ };\n';
	await writeFile(join(cwd, 'src/utils/route.ts'), route);
	await writeFile(join(cwd, 'src/utils/identity.ts'), identity);
	await writeFile(join(cwd, 'src/utils/shape.ts'), 'export type Shape = string;\n');
	await writeFile(
		join(cwd, 'src/utils/index.ts'),
		"export { patterns, other } from './identity';\nexport { unused } from './shape';\n"
	);
	const source = {
		name: 'src/Controller.ts',
		text: [
			"import { path } from './utils/route';",
			"import type { Shape } from './utils/shape';",
			"import { z } from 'zod';",
			"import { gone } from './utils/missing';"
		].join('\n')
	};
	expect(dependencySources(cwd, [source])).toEqual([
		{ name: 'src/utils/route.ts', text: route },
		{ name: 'src/utils/shape.ts', text: 'export type Shape = string;\n' },
		{ name: 'src/utils/identity.ts', text: identity }
	]);
	expect(dependencySources(cwd, [source], { file: 10, total: 10, depth: 2 })).toEqual([
		{
			name: 'src/utils/route.ts',
			text: 'export con\n[cut for size: the first 10 characters of the exported signatures]'
		}
	]);
});
