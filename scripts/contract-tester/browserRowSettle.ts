// @harness-uid u_3ztyhgr3io
import type { Page } from 'playwright';
import { sleep, withDeadline } from './browserRowDeadline';
import type { BrowserCheckResult } from './browserRowLocate';
import { runBrowserCheck } from './browserRowStateChecks';
import type { BrowserCheck } from './browserRowTypes';
import type { ChecksOutcome, Sampler, SettleTiming } from './browserRowLane.types';
export type { ChecksOutcome, SettleTiming } from './browserRowLane.types';

function sample(s: Sampler, check: BrowserCheck): Promise<BrowserCheckResult> {
	return withDeadline(
		runBrowserCheck(s.page, check, s.initialHistory),
		s.timing.waitMs,
		'assertion',
		`check ${check.kind}`
	);
}

/** Poll one check until it matches or its wait runs out; the last non-pass result is returned. */
async function waitForCheck(s: Sampler, check: BrowserCheck): Promise<BrowserCheckResult> {
	const end = Date.now() + s.timing.waitMs;
	for (;;) {
		const res = await sample(s, check);
		if (res.status !== 'fail' || Date.now() >= end) return res;
		await sleep(s.timing.pollMs ?? 40);
	}
}

/** Sample every check repeatedly for the settle window; any lapse is a failure. */
async function holdAll(s: Sampler, checks: BrowserCheck[]): Promise<ChecksOutcome> {
	const end = Date.now() + s.timing.settleMs;
	for (;;) {
		const observed: unknown[] = [];
		for (const check of checks) {
			const res = await sample(s, check);
			if (res.status === 'fail') {
				return { status: 'fail', error: `Did not hold during settle window: ${res.error}` };
			}
			if (res.status !== 'pass') return res;
			observed.push(res.observed);
		}
		if (Date.now() >= end) return { status: 'pass', observed };
		await sleep(s.timing.pollMs ?? 40);
	}
}

/**
 * Wait for each check to reach its expected state (deadline-bounded), then require all of them to
 * stay matched for a settle window, so a state that changes a moment later is never proven.
 */
export async function runChecksSettled(
	page: Page,
	checks: BrowserCheck[],
	initialHistory: number,
	timing: SettleTiming
): Promise<ChecksOutcome> {
	const s: Sampler = { page, initialHistory, timing };
	for (const check of checks) {
		const res = await waitForCheck(s, check);
		if (res.status !== 'pass') return res;
	}
	return holdAll(s, checks);
}
