// @harness-uid u_h2cj5iwl23
import type { StepCase } from './stepAssemble';
import { literalProblem } from './stepLiterals';
import type { StepRow } from './stepPrompts';
import { proofProblem } from './stepProof';

const hxTag = /<\/?hx-[a-z]|(?:locator|querySelector(?:All)?|\$\$?)\(\s*['"`]hx-[a-z]/;
const observation = /^[ \t]*console\.(?:log|info|debug)\(.*\);?[ \t]*\n?/gm;

/** Exact faults a row body can be refused for before any run is spent on it. */
export function bodyProblem(
	body: string,
	test: StepCase,
	row?: Pick<StepRow, 'arrange' | 'call'> & Partial<Pick<StepRow, 'assert'>>,
	setup = '',
	component = false
): string | undefined {
	if (!/\b(?:expect|expectContractError)\s*\(/.test(body))
		return 'The body has no expect(...) on a real observed value.';
	if (hxTag.test(body))
		return 'The body selects an hx-* tag. Rendered output has native tags only (hx-header is <header>, hx-div is <div>, hx-a is <a>, hx-span is <span>). Select the native tag, a class, a role or a data-harness-component attribute.';
	if (
		/\.(?:toHaveAttribute|toHaveText|toBeVisible|toHaveValue|toBeChecked|toBeDisabled)\s*\(/.test(
			body
		)
	)
		return 'expect is Vitest\'s: toHaveAttribute, toHaveText, toBeVisible and toHaveValue do not exist. Read the value first (await locator.getAttribute("href"), .textContent(), .isVisible(), .inputValue()) and assert it with toBe.';
	if (/\b(?:test|it|describe)\s*\(\s*['"`]/.test(body))
		return 'Return only the statements inside the test. The script writes the test(...) wrapper itself.';
	if (!test.browser && /\bbrowserCase\s*\(/.test(body))
		return 'This row runs in Node, not in a browser: do not call browserCase. Call the module directly, or render the component with render() from svelte/server as the reference test does.';
	if (test.browser && /\bbrowserCase\s*\(/.test(body))
		return 'Return only the statements inside browserCase. `page` and `mount` are already in scope.';
	return (
		borrowedClassProblem(body, test.evidence?.throws?.className) ??
		weakProofProblem(body, test.evidence?.values ?? []) ??
		literalProblem(body, setup, row) ??
		proofProblem(body, test, row, setup, component)
	);
}

const fallbacks: [unknown, RegExp, string][] = [
	['', /(?:\?\?|\|\|)\s*(['"`])\1/, '""'],
	[0, /(?:\?\?|\|\|)\s*0\b(?!\.)/, '0'],
	[null, /\?\?\s*null\b/, 'null'],
	[false, /(?:\?\?|\|\|)\s*false\b/, 'false']
];

/** Shapes that pass without proving anything: the strict review refuses each of them. */
function weakProofProblem(body: string, values: readonly unknown[]): string | undefined {
	for (const [value, pattern, shown] of fallbacks)
		if (values.includes(value) && pattern.test(body))
			return (
				'The locked value is ' +
				shown +
				' and the body falls back to ' +
				shown +
				' when nothing is found, so the assertion passes even when the probe finds nothing. Remove the fallback and first prove the probe found the real element (expect(match).not.toBeNull(), or expect(html).toContain("<select")).'
			);
	if (body.split(/\bmount\(/).length > 2)
		return 'The body mounts twice. A second mount is a new component, so it proves nothing about a change. Mount once, then change the prop with await page.evaluate(() => (globalThis as any).contractSetProp("name.inner", value)).';
	const lines = body.split('\n').map((line) => line.trim());
	const repeated = lines.find(
		(line) => line.startsWith('expect(') && lines.filter((other) => other === line).length > 2
	);
	if (repeated) return 'The same assertion is repeated: keep one copy of `' + repeated + '`.';
	for (const [, name] of body.matchAll(/^[ \t]*(?:const|let)\s+([A-Za-z_$][\w$]*)\s*=/gm))
		if (body.split(new RegExp('\\b' + name.replace(/\$/g, '\\$') + '\\b')).length === 2)
			return (
				'`' +
				name +
				'` is computed and never used. Assert it (it is probably the value the row is about) or delete the line.'
			);
}

/** A class taken from the caught error proves nothing unless the row also pins the error's name. */
function borrowedClassProblem(body: string, className?: string): string | undefined {
	if (!className || !new RegExp('\\b(?:const|let)\\s+' + className + '\\s*=').test(body)) return;
	if (new RegExp('\\.name\\s*\\)\\s*\\.toBe\\(\\s*[\'"`]' + className + '[\'"`]').test(body))
		return;
	return (
		'The body takes ' +
		className +
		' from the caught error itself, so the class is not proven. Import the class when the module exports it. When it is not exported, keep the line and also assert the caught error\'s name: expect((caught as Error).name).toBe("' +
		className +
		'").'
	);
}

/** Rendered output has native tags only: an hx-* tag in a selector or an HTML pattern becomes its native tag. */
export function nativeTags(body: string): string {
	return body.replace(/(<\/?|['"`\s>+~,(])hx-(?=[a-z])/g, '$1');
}

/** Remove the one-line prints a row used to observe a value once the row has passed. */
export function stripObservations(body: string): string {
	return body
		.replace(observation, '')
		.replace(/\n{3,}/g, '\n\n')
		.trim();
}

/** Console output of a run, as the default reporter prints it, for the next repair prompt. */
export function printedOutput(output: string): string {
	const blocks: string[] = [];
	const lines = output.split('\n');
	for (let index = 0; index < lines.length; index++) {
		if (!/^stdout \| /.test(lines[index])) continue;
		const block: string[] = [];
		for (index++; index < lines.length && lines[index].trim(); index++)
			if (!/\[vite[\w-]*\]/.test(lines[index])) block.push(lines[index]);
		blocks.push(block.join('\n'));
	}
	const text = blocks.join('\n').trim();
	return text.length > 4_000 ? text.slice(0, 4_000) + '\n…(cut; print a smaller part)' : text;
}
