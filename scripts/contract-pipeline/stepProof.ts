// @harness-uid u_h2cj5iwl23
import type { StepCase } from './stepAssemble';
import type { StepRow } from './stepPrompts';

interface Expectation {
	subject: string;
	matcher: string;
	argument: string;
	index: number;
}

const action =
	/\.(?:click|dblclick|press|fill|type|check|uncheck|selectOption|dispatchEvent)\s*\(|\bcontractSetProp\s*\(/g;
const counted = /\.count\(\)|querySelectorAll\([^)]*\)\.length/;
const countMatcher = /^(?:toHaveLength|toHaveBeenCalledTimes|toHaveBeenCalled)$/;
const received = /\breceiv(?:es|ed)\b|\b(?:called|invoked) with\b/i;
const draws = /\b(?:render|mount)\s*\(/;
const flat = (text: string) => text.replace(/\s+/g, '');

/** The text from an opening bracket to its partner, brackets excluded. */
function enclosed(text: string, open: number): string | undefined {
	let depth = 0;
	for (let at = open; at < text.length; at++) {
		if (text[at] === '(') depth++;
		else if (text[at] === ')' && --depth === 0) return text.slice(open + 1, at);
	}
}

/** Every expect(subject).matcher(argument) in the body, with a named subject replaced by its initialiser. */
export function expectations(body: string): Expectation[] {
	const found: Expectation[] = [];
	for (const match of body.matchAll(/\bexpect\s*\(/g)) {
		const open = match.index + match[0].length - 1;
		const subject = enclosed(body, open);
		if (subject === undefined) continue;
		const rest = body.slice(open + subject.length + 2);
		const call = /^\s*(?:\.not)?\s*\.(\w+)\s*\(/.exec(rest);
		if (!call) continue;
		const argument = enclosed(rest, call[0].length - 1) ?? '';
		const not = /^\s*\.not/.test(rest) ? 'not.' : '';
		found.push({
			subject: flat(resolved(subject, body)).replace(/^await/, ''),
			matcher: not + call[1],
			argument: argument.trim(),
			index: match.index
		});
	}
	return found;
}

function resolved(subject: string, body: string): string {
	const name = subject.trim();
	if (!/^[A-Za-z_$][\w$]*$/.test(name)) return subject;
	const declared = new RegExp('\\b(?:const|let)\\s+' + name.replace(/\$/g, '\\$') + '\\s*=\\s*');
	const start = declared.exec(body);
	if (!start) return subject;
	const from = start.index + start[0].length;
	const end = body.indexOf(';', from);
	return body.slice(from, end < 0 ? undefined : end);
}

const isZero = (item: Expectation) =>
	/^(?:toBe|toEqual|toHaveLength)$/.test(item.matcher) && item.argument === '0';
const isPresent = (item: Expectation) =>
	(/^(?:toBe|toEqual|toHaveLength)$/.test(item.matcher) && /^[1-9]\d*$/.test(item.argument)) ||
	item.matcher === 'toBeGreaterThan';

/** An element count of 0 after an action proves a change only when the same count was not 0 before it. */
function goneProblem(body: string, found: Expectation[]): string | undefined {
	const actions = [...body.matchAll(action)].map((match) => match.index);
	for (const zero of found.filter((item) => isZero(item) && counted.test(item.subject))) {
		const before = actions.filter((at) => at < zero.index);
		if (!before.length) continue;
		const last = before[before.length - 1];
		const proven = found.some(
			(item) => item.index < last && item.subject === zero.subject && isPresent(item)
		);
		if (!proven)
			return 'The body asserts a count of 0 after an action without first proving the element was there, so it passes when the selector never matches anything. Before the action that removes it, assert the same locator with the same selector is present (expect(await sameLocator.count()).toBe(1)), then act, then assert 0.';
	}
}

/** "received X" in the Assert line asks for the recorded argument, and a call count does not show it. */
function receivedProblem(body: string, found: Expectation[], assert: string): string | undefined {
	if (!received.test(assert)) return;
	const names = [...body.matchAll(/\b(?:const|let)\s+([A-Za-z_$][\w$]*)\s*=[^;]*contractCalls/g)]
		.map((match) => match[1])
		.concat('contractCalls', '.mock.calls');
	const page = /contractCalls/.test(body);
	const shown = found.some(
		(item) =>
			!countMatcher.test(item.matcher.replace(/^not\./, '')) &&
			!/\.length$|\.count\(\)$/.test(item.subject) &&
			(item.matcher === 'toHaveBeenCalledWith' ||
				!page ||
				names.some((name) => item.subject.includes(name)))
	);
	if (shown) return;
	return 'The Assert line says the callback received a value, and the body only counts the calls. Also assert the recorded argument itself: in a browser row, const calls = await page.evaluate(() => (globalThis as any).contractCalls["name"]); expect(calls[0][0]).toEqual(theValueTheRowNames);. In a Node row, expect(spy).toHaveBeenCalledWith(theValue).';
}

/** Names the shared setup declares from a render or mount, which a row may read instead of drawing again. */
function drawnNames(setup: string): string[] {
	const names: string[] = [];
	const starts = [...setup.matchAll(/^(?:export\s+)?(?:async\s+)?(?:const|let|function)\s+/gm)];
	starts.forEach((start, index) => {
		const text = setup.slice(start.index, starts[index + 1]?.index);
		if (!draws.test(text)) return;
		const head = text.slice(start[0].length).split(/=|\(/)[0];
		names.push(...(head.match(/[A-Za-z_$][\w$]*/g) ?? []));
	});
	return names;
}

/** A component row is about what the component draws: a body that never draws it tests something else. */
function undrawnProblem(body: string, setup: string, browser: boolean): string | undefined {
	if (draws.test(body)) return;
	if (drawnNames(setup).some((name) => new RegExp('\\b' + name + '\\b').test(body))) return;
	return browser
		? 'The body never mounts the component. Mount the owned component with mount(...) and assert what the page shows or records.'
		: 'The body never renders the component, so it tests a helper or a copied expression instead of the component. Render the owned component with render() from svelte/server (or use the shared rendered value from the setup) and assert on what it drew.';
}

/** Faults the strict review refuses that only show once the assertions are read together. */
export function proofProblem(
	body: string,
	test: Pick<StepCase, 'browser'>,
	row?: Partial<Pick<StepRow, 'assert'>>,
	setup = '',
	component = false
): string | undefined {
	const found = expectations(body);
	return (
		(component ? undrawnProblem(body, setup, test.browser) : undefined) ??
		goneProblem(body, found) ??
		(row?.assert ? receivedProblem(body, found, row.assert) : undefined)
	);
}
