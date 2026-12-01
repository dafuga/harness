import { isDeepStrictEqual } from 'node:util';
import type { Locator, Page } from 'playwright';
import type { BrowserAction, BrowserCheck, BrowserTarget } from './browserRowTypes';

type AriaRole = Parameters<Page['getByRole']>[0];

function resolveRoot(page: Page, within?: BrowserTarget['within']): Page | Locator {
	if (!within) return page;
	if (within.role) {
		return page.getByRole(within.role as AriaRole, within.name ? { name: within.name } : undefined);
	}
	if (within.selector) return page.locator(within.selector);
	return page;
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
		return;
	}
	if (action.kind === 'selectOption') {
		const option = action.value !== undefined ? { value: action.value } : { label: action.label! };
		await locateTarget(page, action.target).selectOption(option);
		return;
	}
	if (action.kind === 'fill') {
		await locateTarget(page, action.target).fill(action.value);
		return;
	}
	if (action.kind === 'press') {
		await page.keyboard.press(action.key);
		return;
	}
	if (action.kind === 'setProp') {
		await page.evaluate(
			({ path, value }) =>
				(
					globalThis as Record<string, unknown> & {
						contractSetProp: (p: string, v: unknown) => Promise<void>;
					}
				).contractSetProp(path, value),
			{ path: action.path, value: action.value }
		);
		return;
	}
	if (action.kind === 'setDomProp') {
		await locateTarget(page, action.target).evaluate(
			(el, { name, value }) => Object.defineProperty(el, name, { value, configurable: true }),
			{ name: action.name, value: action.value }
		);
		return;
	}
	if (action.kind === 'dispatchEvent') {
		await locateTarget(page, action.target).dispatchEvent(action.event);
		return;
	}
	if (action.kind === 'historyBack') {
		await page.goBack();
	}
}

async function checkDomValue(page: Page, check: BrowserCheck): Promise<string | null> {
	if (check.kind === 'count') {
		const actual = await locateTarget(page, check.target).count();
		return actual === check.equals ? null : `count was ${actual}, expected ${check.equals}.`;
	}
	if (check.kind === 'visible') {
		const actual = await locateTarget(page, check.target).isVisible();
		return actual === check.equals ? null : `visible was ${actual}, expected ${check.equals}.`;
	}
	if (check.kind === 'text') {
		const actual = ((await locateTarget(page, check.target).textContent()) ?? '').trim();
		if (check.equals !== undefined && actual !== check.equals) {
			return `text was ${JSON.stringify(actual)}, expected ${JSON.stringify(check.equals)}.`;
		}
		if (check.contains !== undefined && !actual.includes(check.contains)) {
			return `text ${JSON.stringify(actual)} did not contain ${JSON.stringify(check.contains)}.`;
		}
		return null;
	}
	if (check.kind === 'attr') {
		const actual = await locateTarget(page, check.target).getAttribute(check.name);
		return actual === check.equals
			? null
			: `attr ${check.name} was ${JSON.stringify(actual)}, expected ${JSON.stringify(check.equals)}.`;
	}
	if (check.kind === 'hasAttr') {
		const actual = (await locateTarget(page, check.target).getAttribute(check.name)) !== null;
		return actual === check.equals
			? null
			: `hasAttr(${check.name}) was ${actual}, expected ${check.equals}.`;
	}
	return null;
}

async function checkStateValue(
	page: Page,
	check: BrowserCheck,
	initialHistoryLength: number
): Promise<string | null> {
	if (check.kind === 'bound') {
		const actual = await page.evaluate(
			(name) =>
				(globalThis as unknown as { contractBound: Record<string, unknown> }).contractBound[name],
			check.name
		);
		return isDeepStrictEqual(actual, check.equals)
			? null
			: `bound[${check.name}] was ${JSON.stringify(actual)}, expected ${JSON.stringify(check.equals)}.`;
	}
	if (check.kind === 'callCount') {
		const calls = await page.evaluate(
			(name) =>
				(globalThis as unknown as { contractCalls: Record<string, unknown[][]> }).contractCalls[
					name
				] ?? [],
			check.name
		);
		return calls.length === check.equals
			? null
			: `callCount(${check.name}) was ${calls.length}, expected ${check.equals}.`;
	}
	if (check.kind === 'calledWith') {
		const calls = await page.evaluate(
			(name) =>
				(globalThis as unknown as { contractCalls: Record<string, unknown[][]> }).contractCalls[
					name
				] ?? [],
			check.name
		);
		const actual = calls[check.index ?? 0];
		return isDeepStrictEqual(actual, check.equals)
			? null
			: `calledWith(${check.name}) was ${JSON.stringify(actual)}, expected ${JSON.stringify(check.equals)}.`;
	}
	if (check.kind === 'activeElementName') {
		const actual = await page.evaluate(() => {
			const el = document.activeElement;
			if (!el) return '';
			return (el.getAttribute('aria-label') ?? el.textContent ?? '').trim();
		});
		return actual === check.equals
			? null
			: `activeElement name was ${JSON.stringify(actual)}, expected ${JSON.stringify(check.equals)}.`;
	}
	if (check.kind === 'location') {
		const actual = await page.evaluate(
			(field) => (field === 'pathname' ? location.pathname : location.pathname + location.search),
			check.field
		);
		return actual === check.equals
			? null
			: `location.${check.field} was ${JSON.stringify(actual)}, expected ${JSON.stringify(check.equals)}.`;
	}
	if (check.kind === 'historyDelta') {
		const len = await page.evaluate(() => history.length);
		const delta = len - initialHistoryLength;
		return delta === check.equals
			? null
			: `history.length delta was ${delta}, expected ${check.equals}.`;
	}
	return null;
}

export async function runBrowserCheck(
	page: Page,
	check: BrowserCheck,
	initialHistoryLength: number
): Promise<string | null> {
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
