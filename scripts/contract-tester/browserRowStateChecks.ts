// @harness-uid u_s5xhkjzmb2
import type { Page } from 'playwright';
import { DOM_CHECKS } from './browserRowDomChecks';
import { eq } from './browserRowLocate';
import type { BrowserCheck } from './browserRowTypes';
import type { BrowserCheckResult, CheckOf } from './browserRowLane.types';

/** Recorded calls for a callback the row registered, or null when the row never registered it. */
function readCalls(page: Page, name: string): Promise<unknown[][] | null> {
	return page.evaluate((n) => {
		const calls = (globalThis as unknown as { contractCalls?: Record<string, unknown[][]> })
			.contractCalls;
		return calls && Object.prototype.hasOwnProperty.call(calls, n) ? calls[n] : null;
	}, name);
}

const unknownCallback = (name: string): BrowserCheckResult => ({
	status: 'defect',
	error: `Check reads callback "${name}", which the row never registered as a recorded prop.`
});

async function checkBound(page: Page, check: CheckOf<'bound'>): Promise<BrowserCheckResult> {
	const read = await page.evaluate((n) => {
		const bound = (globalThis as unknown as { contractBound?: Record<string, unknown> })
			.contractBound;
		const known = !!bound && Object.prototype.hasOwnProperty.call(bound, n);
		return { known, value: known ? bound![n] : undefined };
	}, check.name);
	if (!read.known) {
		return { status: 'defect', error: `Check reads binding "${check.name}", never bound.` };
	}
	return eq(read.value, check.equals, `bound[${check.name}]`);
}

async function checkCallCount(page: Page, check: CheckOf<'callCount'>) {
	const calls = await readCalls(page, check.name);
	if (!calls) return unknownCallback(check.name);
	return eq(calls.length, check.equals, `callCount(${check.name})`);
}

async function checkCalledWith(page: Page, check: CheckOf<'calledWith'>) {
	const calls = await readCalls(page, check.name);
	if (!calls) return unknownCallback(check.name);
	return eq(calls[check.index ?? 0], check.equals, `calledWith(${check.name})`);
}

async function checkLastCallFirstArgument(
	page: Page,
	check: CheckOf<'lastCallFirstArgument'>
): Promise<BrowserCheckResult> {
	const calls = await readCalls(page, check.name);
	if (!calls) return unknownCallback(check.name);
	if (calls.length === 0) {
		return { status: 'fail', error: `${check.name} was never called.` };
	}
	return eq(calls[calls.length - 1][0], check.equals, `lastCallFirstArgument(${check.name})`);
}

async function checkActiveElementName(page: Page, check: CheckOf<'activeElementName'>) {
	const actual = await page.evaluate(() => {
		const el = document.activeElement;
		return el ? (el.getAttribute('aria-label') ?? el.textContent ?? '').trim() : '';
	});
	return eq(actual, check.equals, 'activeElement name');
}

async function checkLocation(page: Page, check: CheckOf<'location'>) {
	const actual = await page.evaluate(
		(field) => (field === 'pathname' ? location.pathname : location.pathname + location.search),
		check.field
	);
	return eq(actual, check.equals, `location.${check.field}`);
}

const STATE_CHECKS: {
	[K in BrowserCheck['kind']]?: (page: Page, check: CheckOf<K>) => Promise<BrowserCheckResult>;
} = {
	bound: checkBound,
	callCount: checkCallCount,
	calledWith: checkCalledWith,
	lastCallFirstArgument: checkLastCallFirstArgument,
	activeElementName: checkActiveElementName,
	location: checkLocation
};

/** One immediate, non-waiting sample of a check; waiting and settling live in browserRowSettle. */
export async function runBrowserCheck(
	page: Page,
	check: BrowserCheck,
	initialHistoryLength: number
): Promise<BrowserCheckResult> {
	if (check.kind === 'historyDelta') {
		const delta = (await page.evaluate(() => history.length)) - initialHistoryLength;
		return eq(delta, check.equals, 'history.length delta');
	}
	const run = (DOM_CHECKS[check.kind] ?? STATE_CHECKS[check.kind]) as
		| ((p: Page, c: BrowserCheck) => Promise<BrowserCheckResult>)
		| undefined;
	if (!run) return { status: 'invalid', error: `Unsupported check kind ${check.kind}.` };
	return run(page, check);
}
