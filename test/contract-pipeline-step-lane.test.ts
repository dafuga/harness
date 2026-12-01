import { expect, it } from 'vitest';
import { renderStepFile, type StepCase } from '../scripts/contract-pipeline/stepAssemble';
import { assertFacts, factLines } from '../scripts/contract-pipeline/stepFacts';
import { laneSwitched, switchLane } from '../scripts/contract-pipeline/stepLane';
import { casePrompt } from '../scripts/contract-pipeline/stepPrompts';

const row = { title: 'default', arrange: 'no value', call: 'mount', assert: 'value is "a".' };
const make = (): StepCase => ({ name: 'row', comment: '', browser: false, evidence: null });
const skeleton = (test: StepCase) => ({ headers: ['// a', '// b'], imports: [], cases: [test] });

it('moves a Node row of a component to the browser lane after two failures', () => {
	const test = make();
	const options = {
		cwd: '/repo',
		testPath: 'packages/reports/test/evidence/reports.component.select.test.ts',
		skeleton: skeleton(test)
	};
	expect(switchLane(options, test, 1)).toBe(false);
	expect(test.browser).toBe(false);
	expect(switchLane(options, test, 2)).toBe(true);
	expect(laneSwitched(test)).toBe(true);
	const source = renderStepFile(options.skeleton, { imports: [], setup: '', bodies: new Map() });
	expect(source).toContain(
		'import { browserCase } from "../../../../scripts/contract-pipeline/browserCase";'
	);
	expect(source).toContain('() => browserCase(async ({ page, mount }) => {');
	expect(switchLane(options, test, 3)).toBe(false);
	const prompt = casePrompt(row, test, '');
	expect(prompt).toContain('browserCase(async ({ page, mount }) => { HERE })');
	expect(prompt).toContain('moved to the browser lane');
	expect(prompt).not.toContain('at least one awaited Playwright action');
});

it('leaves a function unit and a browser row alone', () => {
	const test = make();
	const options = { cwd: '/repo', testPath: 'test/x.function.y.test.ts', skeleton: skeleton(test) };
	expect(switchLane(options, test, 4)).toBe(false);
	const browser = { ...make(), browser: true };
	const component = { ...options, testPath: 'test/x.component.y.test.ts' };
	expect(switchLane(component, browser, 4)).toBe(false);
	expect(laneSwitched(browser)).toBe(false);
});

it('lists the facts of an Assert line one by one after two failed attempts', () => {
	const assert = 'The alert shows "Failed"; the button is enabled and onsend call count is 0.';
	expect(assertFacts(assert)).toEqual([
		'The alert shows "Failed"',
		'the button is enabled',
		'onsend call count is 0'
	]);
	expect(factLines(assert, 1)).toEqual([]);
	expect(factLines('value is "a".', 3)).toEqual([]);
	expect(factLines(assert, 2).slice(2)).toEqual([
		'1. The alert shows "Failed"',
		'2. the button is enabled',
		'3. onsend call count is 0'
	]);
	const failure = { previous: 'x', diagnostic: 'boom', attempt: 2 };
	const prompt = casePrompt({ ...row, assert }, make(), '', failure);
	expect(prompt).toContain('one expect per numbered fact');
	expect(prompt).toContain('boom');
});
