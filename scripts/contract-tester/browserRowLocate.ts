// @harness-uid u_c2hapjsqge
import { isDeepStrictEqual } from 'node:util';
import type { Locator, Page } from 'playwright';
import type { BrowserTarget } from './browserRowTypes';
import type { UntrustedValue } from './untrustedValue.types';
import { BrowserTargetError } from './BrowserTargetError';
import type { AriaRole, BrowserCheckResult } from './browserRowLane.types';
export type { BrowserCheckResult } from './browserRowLane.types';

export function eq(
	actual: UntrustedValue,
	expected: UntrustedValue,
	label: string
): BrowserCheckResult {
	return isDeepStrictEqual(actual, expected)
		? { status: 'pass', observed: actual }
		: {
				status: 'fail',
				observed: actual,
				error: `${label} was ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}.`
			};
}

function byRole(scope: Page | Locator, role: string, name?: string): Locator {
	return scope.getByRole(role as AriaRole, name !== undefined ? { name, exact: true } : undefined);
}

function resolveRoot(page: Page, within?: BrowserTarget['within']): Page | Locator {
	if (!within) return page;
	if (within.role) return byRole(page, within.role, within.name);
	return within.selector ? page.locator(within.selector) : page;
}

/** Every role name and text match is exact (whole string, case-sensitive). */
export function locateTarget(page: Page, target: BrowserTarget): Locator {
	const scope = resolveRoot(page, target.within);
	let loc: Locator;
	if (target.role) loc = byRole(scope, target.role, target.name);
	else if (target.selector) loc = scope.locator(target.selector);
	else if (target.text !== undefined) loc = scope.getByText(target.text, { exact: true });
	else throw new BrowserTargetError('BrowserTarget requires role, selector, or text.');
	return target.nth !== undefined ? loc.nth(target.nth) : loc;
}
