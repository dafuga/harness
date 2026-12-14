import type { Page } from '@playwright/test';
import { canonicalReachValue, failReach } from './factoryRunUiStateReachSchema';
import type {
	NormalizedStateReach,
	ReachActionLogEntry,
	UiStateReachAction
} from './factoryRunUiStateReach.types';

function hasPayloadKey(value: unknown, key: string, depth = 0): boolean {
	if (depth > 6 || !value || typeof value !== 'object') return false;
	if (Array.isArray(value)) return value.some((item) => hasPayloadKey(item, key, depth + 1));
	const rec = value as Record<string, unknown>;
	if (Object.hasOwn(rec, key) && rec[key] !== undefined && rec[key] !== null && rec[key] !== '') {
		return true;
	}
	return Object.values(rec).some((v) => hasPayloadKey(v, key, depth + 1));
}

function findPayloadValue(args: unknown[], key: string): { found: boolean; value: unknown } {
	for (const arg of args) {
		if (arg && typeof arg === 'object' && !Array.isArray(arg) && key in (arg as Record<string, unknown>)) {
			return { found: true, value: (arg as Record<string, unknown>)[key] };
		}
	}
	return { found: false, value: undefined };
}

function describeReceivedPayload(call: ReachActionLogEntry): string {
	const firstType = call.argTypes?.[0];
	if (firstType && /Event$/.test(firstType)) return firstType;
	if (call.args.length === 0) return 'no arguments';
	return JSON.stringify(call.args).slice(0, 160);
}

function assertSingleActionEntry(
	state: string,
	act: UiStateReachAction,
	log: ReachActionLogEntry[]
): void {
	const propCalls = log.filter((entry) => entry.prop === act.prop);
	if (act.expectedCalls !== undefined && propCalls.length !== act.expectedCalls) {
		failReach(
			`${state}: step=action-count prop="${act.prop}" expected ${act.expectedCalls} call(s), found ${propCalls.length}`
		);
	}
	if (propCalls.length === 0) return;
	const firstCall = propCalls[0];
	if (act.expectedPayloadKeys?.length) {
		const missing = act.expectedPayloadKeys.filter((key) => !hasPayloadKey(firstCall.args, key));
		if (missing.length) {
			failReach(
				`${state}: step=payload prop="${act.prop}" payload is ${describeReceivedPayload(firstCall)}, expected {${act.expectedPayloadKeys.join(', ')}} (missing: ${missing.join(', ')})`
			);
		}
	}
	if (!act.expectedPayloadValues) return;
	for (const [k, expectedVal] of Object.entries(act.expectedPayloadValues)) {
		const actual = findPayloadValue(firstCall.args, k);
		if (!actual.found || canonicalReachValue(actual.value) !== canonicalReachValue(expectedVal)) {
			failReach(
				`${state}: step=payload prop="${act.prop}" field "${k}" expected ${JSON.stringify(expectedVal)}, found ${actual.found ? JSON.stringify(actual.value) : 'missing'}`
			);
		}
	}
}

export async function assertReachActionCalls(
	page: Page,
	state: string,
	reach: NormalizedStateReach
): Promise<void> {
	const { log, unstubbed } = await page.evaluate(() => {
		const win = window as unknown as {
			__harnessActionLog?: ReachActionLogEntry[];
			__harnessUnstubbedActionCalls?: string[];
		};
		return {
			log: Array.isArray(win.__harnessActionLog) ? win.__harnessActionLog : [],
			unstubbed: Array.isArray(win.__harnessUnstubbedActionCalls) ? win.__harnessUnstubbedActionCalls : []
		};
	});
	if (unstubbed.length) {
		failReach(
			`${state}: step=action-stub unstubbed declared action(s) called: ${[...new Set(unstubbed)].join(', ')}`
		);
	}
	for (const act of reach.actions) assertSingleActionEntry(state, act, log);
	const relevantCalls = reach.action ? log.filter((e) => e.prop === reach.action!.prop) : log;
	if (reach.expectedActionCalls !== undefined && relevantCalls.length !== reach.expectedActionCalls) {
		const propLabel = reach.action ? `prop="${reach.action.prop}" ` : '';
		failReach(
			`${state}: step=action-count ${propLabel}expected ${reach.expectedActionCalls} call(s), found ${relevantCalls.length}`
		);
	}
	if (reach.expectedPayloadKeys?.length && relevantCalls.length > 0) {
		const firstCall = relevantCalls[0];
		const missing = reach.expectedPayloadKeys.filter((key) => !hasPayloadKey(firstCall.args, key));
		if (missing.length) {
			failReach(
				`${state}: step=payload payload is ${describeReceivedPayload(firstCall)}, expected {${reach.expectedPayloadKeys.join(', ')}} (missing: ${missing.join(', ')})`
			);
		}
	}
}

export async function assertValuesAfter(
	page: Page,
	rootSel: string,
	state: string,
	checks: Array<{ selector: string; value: string }>
): Promise<void> {
	const badValues = await page.evaluate(
		({ rSel, items }) => {
			const root = (document.querySelector(rSel) as HTMLElement | null) ?? document.body;
			const bad: string[] = [];
			for (const item of items) {
				const el = root.querySelector(item.selector) as HTMLInputElement | HTMLTextAreaElement | null;
				if (!el) {
					bad.push(`${item.selector} expected ${JSON.stringify(item.value)}, found not found`);
				} else if (el.value !== item.value) {
					bad.push(`${item.selector} expected ${JSON.stringify(item.value)}, found ${JSON.stringify(el.value)}`);
				}
			}
			return bad;
		},
		{ rSel: rootSel, items: checks }
	);
	if (badValues.length) failReach(`${state}: step=post-value ${badValues.join('; ')}`);
}

export async function assertClosedAfter(
	page: Page,
	rootSel: string,
	state: string,
	selectors: string[]
): Promise<void> {
	const stillOpen = await page.evaluate(
		({ rSel, sels }) => {
			const root = (document.querySelector(rSel) as HTMLElement | null) ?? document.body;
			const bad: string[] = [];
			for (const sel of sels) {
				const el = root.querySelector(sel) as HTMLElement | null;
				if (!el) continue;
				const style = window.getComputedStyle(el);
				const r = el.getBoundingClientRect();
				if (style.display !== 'none' && style.visibility !== 'hidden' && r.width > 0 && r.height > 0) {
					bad.push(`${sel} is still visible after Escape/close`);
				}
			}
			return bad;
		},
		{ rSel: rootSel, sels: selectors }
	);
	if (stillOpen.length) failReach(`${state}: step=post-closed ${stillOpen.join('; ')}`);
}

export async function assertFocusedAfter(
	page: Page,
	rootSel: string,
	state: string,
	selector: string
): Promise<void> {
	const focusOk = await page.evaluate(
		({ rSel, sel }) => {
			const root = (document.querySelector(rSel) as HTMLElement | null) ?? document.body;
			const expected = root.querySelector(sel) as HTMLElement | null;
			if (!expected) return false;
			const r = expected.getBoundingClientRect();
			if (r.width === 0 && r.height === 0) return true;
			return document.activeElement === expected;
		},
		{ rSel: rootSel, sel: selector }
	);
	if (!focusOk) {
		failReach(`${state}: step=post-focus expected focus to return to "${selector}" after closing dialog`);
	}
}

const SUCCESS_STATE_RE = /^(?:sent|saved|answered)(?:$|[_-]|[A-Z])/i;

export function isSuccessStateName(state: string): boolean {
	return SUCCESS_STATE_RE.test(state.trim());
}

export async function readVisibleRootText(page: Page, rootSel: string): Promise<string> {
	return page.evaluate((rSel) => {
		const root = (document.querySelector(rSel) as HTMLElement | null) ?? document.body;
		return (root.innerText ?? root.textContent ?? '').replace(/\s+/g, ' ').trim();
	}, rootSel);
}

/** Hard check on sent/saved/answered states: visible text must differ from before the action. */
export async function assertSuccessVisibleChange(
	page: Page,
	rootSel: string,
	state: string,
	beforeText: string
): Promise<void> {
	const afterText = await readVisibleRootText(page, rootSel);
	if (afterText === beforeText) {
		failReach(
			`${state}: silent success — visible text did not change after the action ("${afterText.slice(0, 80)}"); every writing action must show a visible result (running, succeeded, failed), not only clear the input`
		);
	}
}
