// @harness-uid u_42mh7yc3f5
import { errors, type Page } from 'playwright';
import { locateTarget } from './browserRowLocate';
import type { BrowserAction, BrowserTarget } from './browserRowTypes';
import type { ActionOf } from './browserRowLane.types';

async function press(page: Page, action: ActionOf<'press'>): Promise<void> {
	if (action.target) {
		const target = locateTarget(page, action.target);
		await target.focus();
		await target.press(action.key);
		return;
	}
	await page.keyboard.press(action.key);
}

async function setProp(page: Page, action: ActionOf<'setProp'>): Promise<void> {
	await page.evaluate(
		({ path, value }) =>
			(
				globalThis as unknown as { contractSetProp: (p: string, v: unknown) => Promise<void> }
			).contractSetProp(path, value),
		{ path: action.path, value: action.value }
	);
}

async function selectOption(page: Page, action: ActionOf<'selectOption'>): Promise<void> {
	const option = action.value !== undefined ? { value: action.value } : { label: action.label! };
	await locateTarget(page, action.target).selectOption(option);
}

async function setDomProp(page: Page, action: ActionOf<'setDomProp'>): Promise<void> {
	await locateTarget(page, action.target).evaluate(
		(el, { name, value }) => Object.defineProperty(el, name, { value, configurable: true }),
		{ name: action.name, value: action.value }
	);
}

const ACTIONS: {
	[K in BrowserAction['kind']]: (page: Page, action: ActionOf<K>) => Promise<unknown>;
} = {
	click: (page, a) => locateTarget(page, a.target).click({ modifiers: a.modifiers }),
	selectOption,
	fill: (page, a) => locateTarget(page, a.target).fill(a.value),
	press,
	setProp,
	setDomProp,
	dispatchEvent: (page, a) => locateTarget(page, a.target).dispatchEvent(a.event),
	historyBack: (page) => page.goBack()
};

/** The module never rendered the element an action targets: a refusal, not a timeout. */
export class TargetMissingError extends Error {
	constructor(kind: string, target: BrowserTarget) {
		super(`${kind} target ${JSON.stringify(target)} was never rendered (exact match).`);
		this.name = 'TargetMissingError';
	}
}

async function waitForTarget(page: Page, kind: string, target: BrowserTarget): Promise<void> {
	try {
		await locateTarget(page, target).first().waitFor({ state: 'attached' });
	} catch (err) {
		throw err instanceof errors.TimeoutError ? new TargetMissingError(kind, target) : err;
	}
}

export async function runBrowserAction(page: Page, action: BrowserAction): Promise<void> {
	if ('target' in action && action.target) await waitForTarget(page, action.kind, action.target);
	const run = ACTIONS[action.kind] as (p: Page, a: BrowserAction) => Promise<unknown>;
	await run(page, action);
}
