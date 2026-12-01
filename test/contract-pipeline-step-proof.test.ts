import { expect, it } from 'vitest';
import type { StepCase } from '../scripts/contract-pipeline/stepAssemble';
import { bodyProblem } from '../scripts/contract-pipeline/stepGuards';
import { expectations, proofProblem } from '../scripts/contract-pipeline/stepProof';

const node: StepCase = { name: 'row', comment: '', browser: false, evidence: null };
const browser: StepCase = { ...node, browser: true };
const mounted = 'await mount("src/Frame.svelte", { open: true });\n';

it('reads each assertion with a named subject replaced by its initialiser', () => {
	const body =
		'const shown = await page\n\t.locator("dialog")\n\t.count();\nexpect(shown).toBe(1);\nexpect(calls[0][0]).not.toEqual({ a: fn(1) });';
	expect(
		expectations(body).map(({ subject, matcher, argument }) => [subject, matcher, argument])
	).toEqual([
		['page.locator("dialog").count()', 'toBe', '1'],
		['calls[0][0]', 'not.toEqual', '{ a: fn(1) }']
	]);
});

it('refuses a count of 0 after an action unless the same count was proven before it', () => {
	const close = 'await page.keyboard.press("Escape");\nexpect(await dialog.count()).toBe(0);';
	const unproven = mounted + 'const dialog = page.locator("dialog");\n' + close;
	expect(proofProblem(unproven, browser)).toContain('without first proving');
	const other = unproven.replace(
		close,
		'expect(await page.locator("[open]").count()).toBe(1);\n' + close
	);
	expect(proofProblem(other, browser)).toContain('same selector');
	const proven = unproven.replace(close, 'expect(await dialog.count()).toBe(1);\n' + close);
	expect(proofProblem(proven, browser)).toBe(undefined);
	const reopened =
		mounted +
		'await page.locator("button").click();\nconst before = await page.locator("dialog").count();\nexpect(before).toBeGreaterThan(0);\nawait page.keyboard.press("Escape");\nconst after = await page.locator("dialog").count();\nexpect(after).toBe(0);';
	expect(proofProblem(reopened, browser)).toBe(undefined);
});

it('leaves a zero that no action precedes and a zero call count alone', () => {
	const absent = mounted + 'expect(await page.locator(".hx-note").count()).toBe(0);';
	expect(proofProblem(absent, browser)).toBe(undefined);
	const quiet =
		mounted +
		'await page.locator("a").click({ modifiers: ["Meta"] });\nconst calls = await page.evaluate(() => (globalThis as any).contractCalls["onroute"]);\nexpect(calls.length).toBe(0);';
	expect(proofProblem(quiet, browser, { assert: 'onroute is not called.' })).toBe(undefined);
});

it('asks for the recorded argument when the row says a callback received a value', () => {
	const row = { assert: 'onroute received location H once (call count 1).' };
	const read =
		'const calls = await page.evaluate(() => (globalThis as any).contractCalls["onroute"]);\n';
	const counted =
		mounted + 'await page.locator("button").click();\n' + read + 'expect(calls.length).toBe(1);';
	expect(proofProblem(counted, browser, row)).toContain('only counts the calls');
	expect(proofProblem(counted + '\nexpect(await page.title()).toBe("x");', browser, row)).toContain(
		'only counts the calls'
	);
	expect(
		proofProblem(counted + '\nexpect(calls[0][0]).toEqual({ screen: "h" });', browser, row)
	).toBe(undefined);
	expect(proofProblem(counted, browser, { assert: 'onroute call count is 1.' })).toBe(undefined);
	const spied = 'route("dev");\nexpect(spy).toHaveBeenCalledTimes(1);';
	expect(proofProblem(spied, node, row)).toContain('only counts the calls');
	expect(proofProblem(spied + '\nexpect(spy).toHaveBeenCalledWith("b");', node, row)).toBe(
		undefined
	);
});

it('refuses a component row that never draws the component', () => {
	const copied = 'const href = search ? "/s" : "/";\nexpect(href).toBe("/");';
	expect(proofProblem(copied, node, undefined, '', true)).toContain('never renders the component');
	expect(proofProblem(copied, browser, undefined, '', true)).toContain(
		'never mounts the component'
	);
	expect(proofProblem(copied, node)).toBe(undefined);
	const setup =
		'const props = { base: "/" };\nconst { body: html } = render(Navbar, { props });\nfunction draw(extra: object) {\n\treturn render(Navbar, { props: { ...props, ...extra } }).body;\n}';
	expect(proofProblem('expect(html).toContain("/s");', node, undefined, setup, true)).toBe(
		undefined
	);
	expect(
		proofProblem('expect(draw({ a: 1 })).toContain("/s");', node, undefined, setup, true)
	).toBe(undefined);
	expect(proofProblem('expect(props.base).toBe("/");', node, undefined, setup, true)).toContain(
		'never renders'
	);
	expect(
		proofProblem('expect(render(Navbar).body).toContain("a");', node, undefined, '', true)
	).toBe(undefined);
});

it('runs the proof rules as part of the body guard', () => {
	const row = { arrange: '', call: '', assert: 'onroute received B once.' };
	const body =
		mounted +
		'expect((await page.evaluate(() => (globalThis as any).contractCalls["onroute"])).length).toBe(1);';
	expect(bodyProblem(body, browser, row, '', true)).toContain('only counts the calls');
	expect(bodyProblem('expect(add(1, 2)).toBe(3);', node, row, '', true)).toContain('never renders');
	expect(bodyProblem('expect(add(1, 2)).toBe(3);', node)).toBe(undefined);
});
