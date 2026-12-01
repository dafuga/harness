// @harness-uid u_h2cj5iwl23
import { dirname, relative, resolve } from 'node:path';
import type { StepCase, StepSkeleton } from './stepAssemble';

const switched = new WeakSet<StepCase>();
/** Failed attempts after which a Node row of a component is moved to the browser lane. */
export const laneSwitchAfter = 2;

export const laneSwitched = (test: StepCase) => switched.has(test);

/**
 * A component row the contract put in the Node lane that a server render cannot prove (effects, events,
 * live DOM state) fails every attempt. After two failures it is built inside browserCase instead.
 */
export function switchLane(
	options: { cwd: string; testPath: string; skeleton: StepSkeleton },
	test: StepCase,
	failed: number
): boolean {
	if (test.browser || failed < laneSwitchAfter || !options.testPath.includes('.component.'))
		return false;
	test.browser = true;
	test.renderOnly = true;
	switched.add(test);
	if (!options.skeleton.imports.some((line) => /\bbrowserCase\b/.test(line))) {
		const from = dirname(resolve(options.cwd, options.testPath));
		const to = resolve(options.cwd, 'scripts/contract-pipeline/browserCase');
		const path = relative(from, to);
		options.skeleton.imports.push(
			'import { browserCase } from ' +
				JSON.stringify(path.startsWith('.') ? path : './' + path) +
				';'
		);
	}
	return true;
}

export const laneNote =
	'LANE CHANGE: a server render cannot prove this row (effects, onMount, event handlers and live DOM state never run in Node). The script now runs this row in a real browser. Rewrite the whole body for browserCase: await mount(<the .svelte file>, props, callbacks, options), read the values from `page`, then assert the locked values. Do not call render() from svelte/server in this row.';

/** Prompt lines for a row that was moved to the browser lane. */
export function laneLines(test: StepCase): string[] {
	if (!laneSwitched(test)) return [];
	return [
		'- this row was moved to the browser lane: await mount(...) of the real .svelte file is required; perform a Playwright action only when the Arrange or Call line describes a user action'
	];
}
