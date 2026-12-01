import { isDeepStrictEqual } from 'node:util';
import type { Locator, Page } from 'playwright';
import type { BrowserAction, BrowserCheck, BrowserTarget } from './browserRowTypes';

type AriaRole = Parameters<Page['getByRole']>[0];

export type BrowserCheckResult =
	| { status: 'pass'; observed: unknown }
	| { status: 'fail'; error: string; observed?: unknown }
	| { status: 'invalid'; error: string };

function eq(actual: unknown, expected: unknown, label: string): BrowserCheckResult {
	return isDeepStrictEqual(actual, expected)
		? { status: 'pass', observed: actual }
		: {
				status: 'fail',
				observed: actual,
				error: `${label} was ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}.`
			};
}

function resolveRoot(page: Page, within?: BrowserTarget['within']): Page | Locator {
	if (!within) return page;
	if (within.role) {
		return page.getByRole(within.role as AriaRole, within.name ? { name: within.name } : undefined);
	}
	return within.selector ? page.locator(within.selector) : page;
}

export function locateTarget(page: Page, target: BrowserTarget): Locator {
	const scope = resolveRoot(page, target.within);
	let loc: Locator;
	if (target.role) {
		loc = scope.getByRole(
			target.role as AriaRole,
			target.name !== undefined ? { name: target.name } : undefined
		);
	} else if (target.selector) {
		loc = scope.locator(target.selector);
	} else if (target.text !== undefined) {
		loc = scope.getByText(target.text);
	} else {
		throw new Error('BrowserTarget requires role, selector, or text.');
	}
	return target.nth !== undefined ? loc.nth(target.nth) : loc;
}

export async function runBrowserAction(page: Page, action: BrowserAction): Promise<void> {
	if (action.kind === 'click') {
		await locateTarget(page, action.target).click({ modifiers: action.modifiers });
	} else if (action.kind === 'selectOption') {
		const option = action.value !== undefined ? { value: action.value } : { label: action.label! };
		await locateTarget(page, action.target).selectOption(option);
	} else if (action.kind === 'fill') {
		await locateTarget(page, action.target).fill(action.value);
	} else if (action.kind === 'press') {
		await page.keyboard.press(action.key);
	} else if (action.kind === 'setProp') {
		await page.evaluate(
			({ path, value }) =>
				(
					globalThis as unknown as {
						contractSetProp: (p: string, v: unknown) => Promise<void>;
					}
				).contractSetProp(path, value),
			{ path: action.path, value: action.value }
		);
	} else if (action.kind === 'setDomProp') {
		await locateTarget(page, action.target).evaluate(
			(el, { name, value }) => Object.defineProperty(el, name, { value, configurable: true }),
			{ name: action.name, value: action.value }
		);
	} else if (action.kind === 'dispatchEvent') {
		await locateTarget(page, action.target).dispatchEvent(action.event);
	} else if (action.kind === 'historyBack') {
		await page.goBack();
	}
}

async function checkDomValue(page: Page, check: BrowserCheck): Promise<BrowserCheckResult> {
	if (check.kind === 'count') {
		return eq(await locateTarget(page, check.target).count(), check.equals, 'count');
	}
	if (check.kind === 'visible') {
		return eq(await locateTarget(page, check.target).isVisible(), check.equals, 'visible');
	}
	if (check.kind === 'text') {
		if (check.equals === undefined && check.contains === undefined) {
			return { status: 'invalid', error: 'text check requires equals or contains.' };
		}
		const actual = ((await locateTarget(page, check.target).textContent()) ?? '').trim();
		if (check.equals !== undefined && actual !== check.equals) {
			return eq(actual, check.equals, 'text');
		}
		if (check.contains !== undefined && !actual.includes(check.contains)) {
			return {
				status: 'fail',
				observed: actual,
				error: `text ${JSON.stringify(actual)} did not contain ${JSON.stringify(check.contains)}.`
			};
		}
		return { status: 'pass', observed: actual };
	}
	if (check.kind === 'attr') {
		const actual = await locateTarget(page, check.target).getAttribute(check.name);
		return eq(actual, check.equals, `attr ${check.name}`);
	}
	if (check.kind === 'hasAttr') {
		const actual = (await locateTarget(page, check.target).getAttribute(check.name)) !== null;
		return eq(actual, check.equals, `hasAttr(${check.name})`);
	}
	return { status: 'invalid', error: `Unsupported DOM check kind.` };
}

async function checkStateValue(
	page: Page,
	check: BrowserCheck,
	initialHistoryLength: number
): Promise<BrowserCheckResult> {
	if (check.kind === 'bound') {
		const actual = await page.evaluate(
			(name) =>
				(globalThis as unknown as { contractBound: Record<string, unknown> }).contractBound[name],
			check.name
		);
		return eq(actual, check.equals, `bound[${check.name}]`);
	}
	if (check.kind === 'callCount' || check.kind === 'calledWith') {
		const calls = await page.evaluate(
			(name) =>
				(globalThis as unknown as { contractCalls: Record<string, unknown[][]> }).contractCalls[
					name
				] ?? [],
			check.name
		);
		if (check.kind === 'callCount')
			return eq(calls.length, check.equals, `callCount(${check.name})`);
		return eq(calls[check.index ?? 0], check.equals, `calledWith(${check.name})`);
	}
	if (check.kind === 'activeElementName') {
		const actual = await page.evaluate(() => {
			const el = document.activeElement;
			return el ? (el.getAttribute('aria-label') ?? el.textContent ?? '').trim() : '';
		});
		return eq(actual, check.equals, 'activeElement name');
	}
	if (check.kind === 'location') {
		const actual = await page.evaluate(
			(field) => (field === 'pathname' ? location.pathname : location.pathname + location.search),
			check.field
		);
		return eq(actual, check.equals, `location.${check.field}`);
	}
	if (check.kind === 'historyDelta') {
		const delta = (await page.evaluate(() => history.length)) - initialHistoryLength;
		return eq(delta, check.equals, 'history.length delta');
	}
	return { status: 'invalid', error: 'Unsupported state check kind.' };
}

export async function runBrowserCheck(
	page: Page,
	check: BrowserCheck,
	initialHistoryLength: number
): Promise<BrowserCheckResult> {
	if (
		check.kind === 'count' ||
		check.kind === 'visible' ||
		check.kind === 'text' ||
		check.kind === 'attr' ||
		check.kind === 'hasAttr'
	) {
		return checkDomValue(page, check);
	}
	return checkStateValue(page, check, initialHistoryLength);
}
