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
	press: z.string().min(1).max(32).optional(),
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
	rejectMessage: nonEmpty.optional(),
	expectedCalls: z.number().int().min(0).max(20).optional(),
	expectedPayloadKeys: z.array(nonEmpty).max(20).optional(),
	expectedPayloadValues: z.record(nonEmpty, z.json()).optional()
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
		actions: z.array(uiStateReachActionSchema).max(10).optional(),
		expectedActionCalls: z.number().int().min(0).max(10).optional(),
		expectedPayloadKeys: z.array(nonEmpty).max(10).optional(),
		expectDisabledBefore: z.array(nonEmpty).max(10).optional(),
		expectDisabledAfter: z.array(nonEmpty).max(10).optional(),
		expectValuesAfter: z.array(uiStateReachValueCheckSchema).max(10).optional(),
		expectClosedAfter: z.array(nonEmpty).max(10).optional(),
		expectFocusedAfter: nonEmpty.optional()
	})
]);

export type UiStateReachClick = z.infer<typeof uiStateReachClickSchema>;
export type UiStateReachAction = z.infer<typeof uiStateReachActionSchema>;
export type UiStateReach = z.infer<typeof uiStateReachSchema>;

export type NormalizedStateReach = {
	clicks: UiStateReachClick[];
	action?: UiStateReachAction;
	actions: UiStateReachAction[];
	expectedActionCalls?: number;
	expectedPayloadKeys?: string[];
	expectDisabledBefore?: string[];
	expectDisabledAfter?: string[];
	expectValuesAfter?: Array<{ selector: string; value: string }>;
	expectClosedAfter?: string[];
	expectFocusedAfter?: string;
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
			actions: action ? [action] : [],
			expectedActionCalls: hasStub ? 1 : 0,
			...(expectedPayloadKeys ? { expectedPayloadKeys } : {})
		};
	}
	const actions: UiStateReachAction[] = reach.actions?.length
		? [...reach.actions]
		: reach.action
			? [reach.action]
			: [];
	return {
		clicks: reach.clicks,
		...(reach.action ? { action: reach.action } : {}),
		actions,
		...(reach.expectedActionCalls !== undefined
			? { expectedActionCalls: reach.expectedActionCalls }
			: !reach.actions?.length && reach.action
				? { expectedActionCalls: 1 }
				: {}),
		...(reach.expectedPayloadKeys ? { expectedPayloadKeys: reach.expectedPayloadKeys } : {}),
		...(reach.expectDisabledBefore ? { expectDisabledBefore: reach.expectDisabledBefore } : {}),
		...(reach.expectDisabledAfter ? { expectDisabledAfter: reach.expectDisabledAfter } : {}),
		...(reach.expectValuesAfter ? { expectValuesAfter: reach.expectValuesAfter } : {}),
		...(reach.expectClosedAfter ? { expectClosedAfter: reach.expectClosedAfter } : {}),
		...(reach.expectFocusedAfter ? { expectFocusedAfter: reach.expectFocusedAfter } : {})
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
	kind?: string;
	design?: ReadonlyArray<{ html?: string }>;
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
	const hasDialogOrClose =
		(plan.kind === 'component' && (actionProps.has('close') || actionProps.has('onCancel'))) ||
		(Array.isArray(plan.design) && plan.design.some((vp) => /role\s*=\s*["']dialog["']/i.test(vp.html ?? '')));
	if (hasDialogOrClose && states.length > 0) {
		const hasEscapeReach = states.some((st) => {
			if ('notApplicable' in st || !st.reach) return false;
			const parsed = uiStateReachSchema.safeParse(st.reach);
			if (!parsed.success) return false;
			return normalizeStateReach(parsed.data).clicks.some((c) => c.press === 'Escape');
		});
		if (!hasEscapeReach) {
			issues.push(
				'Dialog/closable component must declare a reach state with press: "Escape" proving Escape closes it and returns focus to its opener'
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
		if (click.press !== undefined) {
			const focused = await page.evaluate(
				({ rSel, selector, nth }) => {
					const root = (document.querySelector(rSel) as HTMLElement | null) ?? document.body;
					const matches = Array.from(root.querySelectorAll(selector));
					const target = (matches[nth ?? 0] ?? root.querySelector(selector)) as HTMLElement | null;
					if (!target) return false;
					target.focus();
					return true;
				},
				{ rSel: rootSel, selector: click.selector, nth: click.nth }
			);
			if (!focused) {
				failReach(
					`${state}: step=press[${stepIdx}] selector="${click.selector}" nth=${click.nth ?? 0} expected target to focus before pressing ${click.press}, found none`
				);
			}
			await page.keyboard.press(click.press);
			await page.waitForTimeout(60);
			continue;
		}
		if (click.drag) {
			const dragBox = await page.evaluate(
				({ rSel, selector, nth }) => {
					const root = (document.querySelector(rSel) as HTMLElement | null) ?? document.body;
					const matches = Array.from(root.querySelectorAll(selector));
					const target = matches[nth ?? 0] as HTMLElement | undefined;
					if (!target) return null;
					const r = target.getBoundingClientRect();
					if (r.width <= 0 || r.height <= 0) return null;
					return { x: r.left, y: r.top, width: r.width, height: r.height };
				},
				{ rSel: rootSel, selector: click.selector, nth: click.nth }
			);
			if (!dragBox) {
				failReach(
					`${state}: step=drag[${stepIdx}] selector="${click.selector}" nth=${click.nth ?? 0} expected visible drag target, found none`
				);
			}
			const [fx, fy] = click.drag.from;
			const [tx, ty] = click.drag.to;
			const startX = dragBox.x + dragBox.width * fx;
			const startY = dragBox.y + dragBox.height * fy;
			const endX = dragBox.x + dragBox.width * tx;
			const endY = dragBox.y + dragBox.height * ty;
			await page.mouse.move(startX, startY);
			await page.mouse.down();
			await page.mouse.move(endX, endY, { steps: 8 });
			await page.mouse.up();
			await page.waitForTimeout(60);
			continue;
		}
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

	const { log, unstubbed } = await page.evaluate(() => {
		const win = window as unknown as {
			__harnessActionLog?: Array<{ prop: string; args: unknown[]; argTypes?: string[] }>;
			__harnessUnstubbedActionCalls?: string[];
		};
		return {
			log: Array.isArray(win.__harnessActionLog) ? win.__harnessActionLog : [],
			unstubbed: Array.isArray(win.__harnessUnstubbedActionCalls)
				? win.__harnessUnstubbedActionCalls
				: []
		};
	});
	if (unstubbed.length) {
		failReach(
			`${state}: step=action-stub unstubbed declared action(s) called: ${[...new Set(unstubbed)].join(', ')}`
		);
	}
	const findPayloadValue = (args: unknown[], key: string): { found: boolean; value: unknown } => {
		for (const arg of args) {
			if (arg && typeof arg === 'object' && !Array.isArray(arg) && key in (arg as Record<string, unknown>)) {
				return { found: true, value: (arg as Record<string, unknown>)[key] };
			}
		}
		return { found: false, value: undefined };
	};
	for (const act of reach.actions) {
		const propCalls = log.filter((entry) => entry.prop === act.prop);
		if (act.expectedCalls !== undefined && propCalls.length !== act.expectedCalls) {
			failReach(
				`${state}: step=action-count prop="${act.prop}" expected ${act.expectedCalls} call(s), found ${propCalls.length}`
			);
		}
		if (act.expectedPayloadKeys?.length && propCalls.length > 0) {
			const firstCall = propCalls[0];
			const missing = act.expectedPayloadKeys.filter((key) => !hasPayloadKey(firstCall.args, key));
			if (missing.length) {
				const firstType = firstCall.argTypes?.[0];
				const receivedDesc =
					firstType && /Event$/.test(firstType)
						? firstType
						: firstCall.args.length === 0
							? 'no arguments'
							: JSON.stringify(firstCall.args).slice(0, 160);
				failReach(
					`${state}: step=payload prop="${act.prop}" payload is ${receivedDesc}, expected {${act.expectedPayloadKeys.join(', ')}} (missing: ${missing.join(', ')})`
				);
			}
		}
		if (act.expectedPayloadValues && propCalls.length > 0) {
			const firstCall = propCalls[0];
			for (const [k, expectedVal] of Object.entries(act.expectedPayloadValues)) {
				const actual = findPayloadValue(firstCall.args, k);
				if (!actual.found || canonical(actual.value) !== canonical(expectedVal)) {
					failReach(
						`${state}: step=payload prop="${act.prop}" field "${k}" expected ${JSON.stringify(expectedVal)}, found ${actual.found ? JSON.stringify(actual.value) : 'missing'}`
					);
				}
			}
		}
	}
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
	if (reach.expectDisabledAfter?.length) {
		const notDisabledAfter = await page.evaluate(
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
			{ rSel: rootSel, selectors: reach.expectDisabledAfter }
		);
		if (notDisabledAfter.length) {
			const details = notDisabledAfter
				.map((b) => `${state}: step=post-disabled ${b.selector} must be disabled after interaction, is ${b.found}`)
				.join('; ');
			failReach(details);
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
	if (reach.expectClosedAfter?.length) {
		const stillOpen = await page.evaluate(
			({ rSel, selectors }) => {
				const root = (document.querySelector(rSel) as HTMLElement | null) ?? document.body;
				const bad: string[] = [];
				for (const sel of selectors) {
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
			{ rSel: rootSel, selectors: reach.expectClosedAfter }
		);
		if (stillOpen.length) {
			failReach(`${state}: step=post-closed ${stillOpen.join('; ')}`);
		}
	}
	if (reach.expectFocusedAfter) {
		const focusOk = await page.evaluate(
			({ rSel, selector }) => {
				const root = (document.querySelector(rSel) as HTMLElement | null) ?? document.body;
				const expected = root.querySelector(selector);
				return Boolean(expected && document.activeElement === expected);
			},
			{ rSel: rootSel, selector: reach.expectFocusedAfter }
		);
		if (!focusOk) {
			failReach(
				`${state}: step=post-focus expected focus to return to "${reach.expectFocusedAfter}" after closing dialog`
			);
		}
	}
}
