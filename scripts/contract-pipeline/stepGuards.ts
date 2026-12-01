// @harness-uid u_h2cj5iwl23
import type { StepCase } from './stepAssemble';

const hxTag = /<\/?hx-[a-z]|(?:locator|querySelector(?:All)?|\$\$?)\(\s*['"`]hx-[a-z]/;
const observation = /^[ \t]*console\.(?:log|info|debug)\(.*\);?[ \t]*\n?/gm;

/** Exact faults a row body can be refused for before any run is spent on it. */
export function bodyProblem(body: string, test: StepCase): string | undefined {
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
	return borrowedClassProblem(body, test.evidence?.throws?.className);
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
