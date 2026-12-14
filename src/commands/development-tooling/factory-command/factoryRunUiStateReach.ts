// @harness-uid u_kw7hf3onif
// Typed interaction reach sequences for plan states that share fixtureProps with
// populated (e.g. selected, confirming, sending, sent, failed). Replays planned
// binding clicks with deterministic action stubs (never real network requests)
// and verifies action call counts, payload keys, and pre-click disabled state.
import type { Page } from '@playwright/test';
import { z } from 'zod';

const nonEmpty = z.string().refine((v) => v.trim().length > 0);

export const uiStateReachClickSchema = z.strictObject({
	selector: nonEmpty,
	nth: z.number().int().min(0).max(50).optional(),
	doubleClick: z.boolean().optional(),
	fill: z.string().max(400).optional(),
	drag: z
		.strictObject({
			from: z.tuple([z.number(), z.number()]),
			to: z.tuple([z.number(), z.number()])
		})
		.optional()
});

export const uiStateReachValueCheckSchema = z.strictObject({
	selector: nonEmpty,
	value: z.string().max(400)
});

export const uiStateReachActionSchema = z.strictObject({
	prop: nonEmpty,
	outcome: z.enum(['pending', 'resolves', 'rejects']),
	resolveValue: z.json().optional(),
	rejectMessage: nonEmpty.optional()
});

export const plannerStateReachSchema = z.strictObject({
	steps: z.array(z.strictObject({ click: nonEmpty })).min(1).max(12),
	stub: z
		.strictObject({
			action: nonEmpty,
			outcome: z.enum(['pending', 'resolve', 'reject']),
			error: nonEmpty.optional()
		})
		.optional()
});

export const uiStateReachSchema = z.union([
	plannerStateReachSchema,
	z.strictObject({
		clicks: z.array(uiStateReachClickSchema).max(12),
		action: uiStateReachActionSchema.optional(),
		expectedActionCalls: z.number().int().min(0).max(10).optional(),
		expectedPayloadKeys: z.array(nonEmpty).max(10).optional(),
		expectDisabledBefore: z.array(nonEmpty).max(10).optional(),
		expectValuesAfter: z.array(uiStateReachValueCheckSchema).max(10).optional()
	})
]);

export type UiStateReachClick = z.infer<typeof uiStateReachClickSchema>;
export type UiStateReachAction = z.infer<typeof uiStateReachActionSchema>;
export type UiStateReach = z.infer<typeof uiStateReachSchema>;

export type NormalizedStateReach = {
	clicks: UiStateReachClick[];
	action?: UiStateReachAction;
	expectedActionCalls: number;
	expectedPayloadKeys?: string[];
	expectDisabledBefore?: string[];
	expectValuesAfter?: Array<{ selector: string; value: string }>;
};

export function normalizeStateReach(reach: UiStateReach): NormalizedStateReach {
	if ('steps' in reach) {
		const hasStub = Boolean(reach.stub);
		const clicks: UiStateReachClick[] = reach.steps.map((s, idx) => ({
			selector: s.click,
			...(hasStub && idx === reach.steps.length - 1 ? { doubleClick: true } : {})
		}));
		const action: UiStateReachAction | undefined = reach.stub
			? {
					prop: reach.stub.action,
					outcome:
						reach.stub.outcome === 'resolve'
							? 'resolves'
							: reach.stub.outcome === 'reject'
								? 'rejects'
								: 'pending',
					...(reach.stub.error ? { rejectMessage: reach.stub.error } : {})
				}
			: undefined;
		const expectedPayloadKeys =
			action?.prop === 'submitAnswer' ? ['itemId', 'option'] : undefined;
		return {
			clicks,
			...(action ? { action } : {}),
			expectedActionCalls: hasStub ? 1 : 0,
			...(expectedPayloadKeys ? { expectedPayloadKeys } : {})
		};
	}
	return {
		clicks: reach.clicks,
		...(reach.action ? { action: reach.action } : {}),
		expectedActionCalls: reach.expectedActionCalls ?? (reach.action ? 1 : 0),
		...(reach.expectedPayloadKeys ? { expectedPayloadKeys: reach.expectedPayloadKeys } : {}),
		...(reach.expectDisabledBefore ? { expectDisabledBefore: reach.expectDisabledBefore } : {}),
		...(reach.expectValuesAfter ? { expectValuesAfter: reach.expectValuesAfter } : {})
	};
}

const USER_ACTION_WHEN_RE =
	/\b(?:clicks?|selects?|chooses?|submits?|confirms?|confirmed|in\s+flight|accepts?|rejects?|toggles?|opens?|presses?|retries?|sends?)\b/i;

function splitSelectors(raw: string): string[] {
	return raw
		.split(',')
		.map((s) => s.trim())
		.filter(Boolean);
}

function bindingSelectorSet(bindings: ReadonlyArray<{ selector?: string }>): Set<string> {
	const out = new Set<string>();
	for (const b of bindings) {
		if (typeof b.selector !== 'string') continue;
		out.add(b.selector.trim());
		for (const part of splitSelectors(b.selector)) out.add(part);
	}
	return out;
}

function selectorAllowed(selector: string, allowed: ReadonlySet<string>): boolean {
	const trimmed = selector.trim();
	if (allowed.has(trimmed)) return true;
	return splitSelectors(trimmed).some((part) => allowed.has(part));
}

function canonical(value: unknown): string {
	if (value === null || typeof value !== 'object') return JSON.stringify(value);
	if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
	const keys = Object.keys(value as Record<string, unknown>).sort();
	return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical((value as Record<string, unknown>)[k])}`).join(',')}}`;
}

/** Validate state.reach definitions and flag user-action states that duplicate populated without reach. */
export function planStateReachIssues(plan: {
	bindings?: ReadonlyArray<{ kind?: string; prop?: string; selector?: string }>;
	states?: ReadonlyArray<Record<string, unknown>>;
}): string[] {
	const issues: string[] = [];
	const bindings = Array.isArray(plan.bindings) ? plan.bindings : [];
	const states = Array.isArray(plan.states) ? plan.states : [];
	const allowedSelectors = bindingSelectorSet(bindings);
	const actionProps = new Set(
		bindings.filter((b) => b.kind === 'action' && typeof b.prop === 'string').map((b) => b.prop!)
	);
	const populated = states.find((s) => s.name === 'populated' && !('notApplicable' in s));
	const populatedSig =
		populated && populated.fixtureProps && typeof populated.fixtureProps === 'object'
			? canonical(populated.fixtureProps)
			: undefined;

	for (const st of states) {
		if ('notApplicable' in st) continue;
		const name = typeof st.name === 'string' ? st.name : 'unknown';
		const when = typeof st.when === 'string' ? st.when : '';
		const reachRaw = st.reach;
		if (reachRaw !== undefined) {
			const parsed = uiStateReachSchema.safeParse(reachRaw);
			if (!parsed.success) {
				issues.push(`State "${name}" has invalid reach schema: ${parsed.error.issues[0]?.message ?? 'invalid'}`);
				continue;
			}
			const reach = normalizeStateReach(parsed.data);
			for (const click of reach.clicks) {
				if (!selectorAllowed(click.selector, allowedSelectors)) {
					issues.push(
						`State "${name}" reach click selector "${click.selector}" is not declared in uiWiring.bindings`
					);
				}
			}
			for (const sel of reach.expectDisabledBefore ?? []) {
				if (!selectorAllowed(sel, allowedSelectors)) {
					issues.push(
						`State "${name}" reach expectDisabledBefore selector "${sel}" is not declared in uiWiring.bindings`
					);
				}
			}
			for (const check of reach.expectValuesAfter ?? []) {
				if (!selectorAllowed(check.selector, allowedSelectors)) {
					issues.push(
						`State "${name}" reach expectValuesAfter selector "${check.selector}" is not declared in uiWiring.bindings`
					);
				}
			}
			if (reach.action && !actionProps.has(reach.action.prop)) {
				issues.push(
					`State "${name}" reach action prop "${reach.action.prop}" is not declared as an action binding`
				);
			}
			continue;
		}
		if (
			name !== 'populated' &&
			populatedSig !== undefined &&
			st.fixtureProps &&
			typeof st.fixtureProps === 'object' &&
			canonical(st.fixtureProps) === populatedSig &&
			USER_ACTION_WHEN_RE.test(when)
		) {
			issues.push(
				`State "${name}" describes a user action ("${when}") with identical fixtureProps to "populated" but defines no "reach" click/stub sequence`
			);
		}
	}
	return issues;
}

function failReach(reason: string): never {
	throw Object.assign(new Error(reason), { code: 'PART_REVIEW_FAILED', stage: 'render' });
}

function hasPayloadKey(value: unknown, key: string, depth = 0): boolean {
	if (depth > 6 || !value || typeof value !== 'object') return false;
	if (Array.isArray(value)) return value.some((item) => hasPayloadKey(item, key, depth + 1));
	const rec = value as Record<string, unknown>;
	if (Object.hasOwn(rec, key) && rec[key] !== undefined && rec[key] !== null && rec[key] !== '') {
		return true;
	}
	return Object.values(rec).some((v) => hasPayloadKey(v, key, depth + 1));
}

/**
 * Execute a state's reach sequence on the mounted page before screenshot capture.
 * Asserts pre-click disabled selectors, replays clicks (including doubleClick),
 * and checks exact action call count and payload keys.
 */
export async function executeStateReach(
	page: Page,
	part: string,
	state: string,
	rawReach: UiStateReach
): Promise<void> {
	const reach = normalizeStateReach(rawReach);
	const rootSel = `[data-part="${part.replaceAll('"', '\\"')}"]`;

	if (reach.expectDisabledBefore?.length) {
		const notDisabled = await page.evaluate(
			({ rSel, selectors }) => {
				const root = (document.querySelector(rSel) as HTMLElement | null) ?? document.body;
				const bad: Array<{ selector: string; found: string }> = [];
				for (const sel of selectors) {
					const el = root.querySelector(sel) as HTMLButtonElement | null;
					if (!el) {
						bad.push({ selector: sel, found: 'not found' });
						continue;
					}
					const disabled = Boolean(el.disabled) || el.getAttribute('aria-disabled') === 'true';
					if (!disabled) bad.push({ selector: sel, found: 'enabled' });
				}
				return bad;
			},
			{ rSel: rootSel, selectors: reach.expectDisabledBefore }
		);
		if (notDisabled.length) {
			const details = notDisabled
				.map((b) => `${state}: step=pre-check ${b.selector} must be disabled before a selection, is ${b.found}`)
				.join('; ');
			failReach(details);
		}
	}

	for (let stepIdx = 0; stepIdx < reach.clicks.length; stepIdx += 1) {
		const click = reach.clicks[stepIdx];
		if (click.fill !== undefined) {
			const fillRes = await page.evaluate(
				({ rSel, selector, nth, fillValue }) =>
					new Promise<{ ok: boolean; reason?: string }>((resolve) => {
						const root = (document.querySelector(rSel) as HTMLElement | null) ?? document.body;
						const matches = Array.from(root.querySelectorAll(selector));
						const target = matches[nth ?? 0] as HTMLInputElement | HTMLTextAreaElement | undefined;
						if (!target) {
							resolve({
								ok: false,
								reason: `selector="${selector}" nth=${nth ?? 0} expected matching input, found 0 elements`
							});
							return;
						}
						target.value = fillValue;
						target.dispatchEvent(new Event('input', { bubbles: true }));
						target.dispatchEvent(new Event('change', { bubbles: true }));
						setTimeout(() => resolve({ ok: true }), 50);
					}),
				{ rSel: rootSel, selector: click.selector, nth: click.nth, fillValue: click.fill }
			);
			if (!fillRes.ok) {
				failReach(`${state}: step=fill[${stepIdx}] ${fillRes.reason}`);
			}
			continue;
		}
		const res = await page.evaluate(
			({ rSel, selector, nth, doubleClick }) =>
				new Promise<{ ok: boolean; reason?: string }>((resolve) => {
					const root = (document.querySelector(rSel) as HTMLElement | null) ?? document.body;
					const matches = Array.from(root.querySelectorAll(selector));
					if (!matches.length) {
						resolve({
							ok: false,
							reason: `click on ${selector} ${nth ?? 0} expected clickable element, found 0 elements`
						});
						return;
					}
					let target: HTMLElement | undefined;
					if (matches.length === 1) {
						const only = matches[0] as HTMLElement;
						const tag = only.tagName.toLowerCase();
						const isClickable =
							tag === 'button' ||
							tag === 'a' ||
							tag === 'input' ||
							only.getAttribute('role') === 'button' ||
							only.getAttribute('role') === 'radio' ||
							only.getAttribute('role') === 'option';
						if (isClickable) {
							target = only;
						} else {
							const clickables = Array.from(
								only.querySelectorAll('button, a, [role="button"], [role="radio"], [role="option"], input[type="radio"]')
							) as HTMLElement[];
							target = clickables[nth ?? 0];
						}
					} else {
						target = matches[nth ?? 0] as HTMLElement | undefined;
					}
					if (!target) {
						resolve({
							ok: false,
							reason: `click on ${selector} ${nth ?? 0} expected clickable target, found none`
						});
						return;
					}
					const btn = target as HTMLButtonElement;
					if (btn.disabled || target.getAttribute('aria-disabled') === 'true') {
						resolve({
							ok: false,
							reason: `click on ${selector} ${nth ?? 0} expected enabled target, found disabled`
						});
						return;
					}
					const snap = () => {
						const win = window as unknown as { __harnessActionCalls?: number };
						const aria = Array.from(
							root.querySelectorAll('[aria-checked],[aria-pressed],[aria-selected],[aria-expanded],[aria-disabled],input,button')
						)
							.map((el) => {
								const h = el as HTMLInputElement;
								return [
									h.tagName,
									h.id,
									h.getAttribute('aria-checked') ?? '',
									h.getAttribute('aria-pressed') ?? '',
									h.getAttribute('aria-selected') ?? '',
									h.getAttribute('aria-expanded') ?? '',
									h.getAttribute('aria-disabled') ?? '',
									h.disabled ? '1' : '0',
									h.checked ? '1' : '0'
								].join(':');
							})
							.join('|');
						return `${win.__harnessActionCalls ?? 0}#${root.innerHTML.length}#${root.innerText}#${aria}`;
					};
					const before = snap();
					target.click();
					if (doubleClick && !btn.disabled && target.getAttribute('aria-disabled') !== 'true') {
						target.click();
					}
					setTimeout(() => {
						const after = snap();
						if (after === before) {
							resolve({
								ok: false,
								reason: `click on ${selector} ${nth ?? 0} changed nothing (expected visible, ARIA, or action state change)`
							});
							return;
						}
						resolve({ ok: true });
					}, 50);
				}),
			{
				rSel: rootSel,
				selector: click.selector,
				nth: click.nth,
				doubleClick: Boolean(click.doubleClick)
			}
		);
		if (!res.ok) {
			failReach(`${state}: step=click[${stepIdx}] ${res.reason}`);
		}
	}

	const log = await page.evaluate(() => {
		const win = window as unknown as {
			__harnessActionLog?: Array<{ prop: string; args: unknown[]; argTypes?: string[] }>;
		};
		return Array.isArray(win.__harnessActionLog) ? win.__harnessActionLog : [];
	});
	const relevantCalls = reach.action
		? log.filter((entry) => entry.prop === reach.action!.prop)
		: log;
	if (
		reach.expectedActionCalls !== undefined &&
		relevantCalls.length !== reach.expectedActionCalls
	) {
		const propLabel = reach.action ? `prop="${reach.action.prop}" ` : '';
		failReach(
			`${state}: step=action-count ${propLabel}expected ${reach.expectedActionCalls} call(s), found ${relevantCalls.length}`
		);
	}
	if (reach.expectedPayloadKeys?.length && relevantCalls.length > 0) {
		const firstCall = relevantCalls[0];
		const firstArgs = firstCall.args;
		const missing = reach.expectedPayloadKeys.filter((key) => !hasPayloadKey(firstArgs, key));
		if (missing.length) {
			const firstType = firstCall.argTypes?.[0];
			const receivedDesc =
				firstType && /Event$/.test(firstType)
					? firstType
					: firstArgs.length === 0
						? 'no arguments'
						: JSON.stringify(firstArgs).slice(0, 160);
			failReach(
				`${state}: step=payload payload is ${receivedDesc}, expected {${reach.expectedPayloadKeys.join(', ')}} (missing: ${missing.join(', ')})`
			);
		}
	}
	if (reach.expectValuesAfter?.length) {
		const badValues = await page.evaluate(
			({ rSel, checks }) => {
				const root = (document.querySelector(rSel) as HTMLElement | null) ?? document.body;
				const bad: string[] = [];
				for (const item of checks) {
					const el = root.querySelector(item.selector) as HTMLInputElement | HTMLTextAreaElement | null;
					if (!el) {
						bad.push(`${item.selector} expected ${JSON.stringify(item.value)}, found not found`);
						continue;
					}
					if (el.value !== item.value) {
						bad.push(`${item.selector} expected ${JSON.stringify(item.value)}, found ${JSON.stringify(el.value)}`);
					}
				}
				return bad;
			},
			{ rSel: rootSel, checks: reach.expectValuesAfter }
		);
		if (badValues.length) {
			failReach(`${state}: step=post-value ${badValues.join('; ')}`);
		}
	}
}
