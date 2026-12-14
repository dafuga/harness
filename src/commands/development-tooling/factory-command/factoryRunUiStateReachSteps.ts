import type { Page } from '@playwright/test';
import { failReach } from './factoryRunUiStateReachSchema';
import type { UiStateReachClick } from './factoryRunUiStateReach.types';

export async function assertDisabledSelectors(
	page: Page,
	rootSel: string,
	state: string,
	selectors: string[],
	stepName: string,
	clause: string
): Promise<void> {
	const notDisabled = await page.evaluate(
		({ rSel, sels }) => {
			const root = (document.querySelector(rSel) as HTMLElement | null) ?? document.body;
			const bad: Array<{ selector: string; found: string }> = [];
			for (const sel of sels) {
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
		{ rSel: rootSel, sels: selectors }
	);
	if (notDisabled.length) {
		const details = notDisabled
			.map((b) => `${state}: step=${stepName} ${b.selector} ${clause}, is ${b.found}`)
			.join('; ');
		failReach(details);
	}
}

async function runPressStep(
	page: Page,
	rootSel: string,
	state: string,
	stepIdx: number,
	click: UiStateReachClick
): Promise<void> {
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
	await page.keyboard.press(click.press!);
	await page.waitForTimeout(60);
}

async function runDragStep(
	page: Page,
	rootSel: string,
	state: string,
	stepIdx: number,
	click: UiStateReachClick
): Promise<void> {
	const dragBox = await page.evaluate(
		({ rSel, selector, nth }) => {
			const root = (document.querySelector(rSel) as HTMLElement | null) ?? document.body;
			const target = Array.from(root.querySelectorAll(selector))[nth ?? 0] as HTMLElement | undefined;
			if (!target) return null;
			const r = target.getBoundingClientRect();
			return r.width > 0 && r.height > 0 ? { x: r.left, y: r.top, width: r.width, height: r.height } : null;
		},
		{ rSel: rootSel, selector: click.selector, nth: click.nth }
	);
	if (!dragBox) {
		failReach(
			`${state}: step=drag[${stepIdx}] selector="${click.selector}" nth=${click.nth ?? 0} expected visible drag target, found none`
		);
	}
	const [fx, fy] = click.drag!.from;
	const [tx, ty] = click.drag!.to;
	await page.mouse.move(dragBox.x + dragBox.width * fx, dragBox.y + dragBox.height * fy);
	await page.mouse.down();
	await page.mouse.move(dragBox.x + dragBox.width * tx, dragBox.y + dragBox.height * ty, { steps: 8 });
	await page.mouse.up();
	await page.waitForTimeout(60);
}

async function runFillStep(
	page: Page,
	rootSel: string,
	state: string,
	stepIdx: number,
	click: UiStateReachClick
): Promise<void> {
	const fillRes = await page.evaluate(
		({ rSel, selector, nth, fillValue }) =>
			new Promise<{ ok: boolean; reason?: string }>((resolve) => {
				const root = (document.querySelector(rSel) as HTMLElement | null) ?? document.body;
				const target = Array.from(root.querySelectorAll(selector))[nth ?? 0] as
					| HTMLInputElement
					| HTMLTextAreaElement
					| undefined;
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
		{ rSel: rootSel, selector: click.selector, nth: click.nth, fillValue: click.fill! }
	);
	if (!fillRes.ok) failReach(`${state}: step=fill[${stepIdx}] ${fillRes.reason}`);
}

const CLICKABLE_SEL = 'button, a, [role="button"], [role="radio"], [role="option"], input[type="radio"]';

async function readReachDomSnap(page: Page, rootSel: string): Promise<string> {
	return page.evaluate((rSel) => {
		const root = (document.querySelector(rSel) as HTMLElement | null) ?? document.body;
		const win = window as unknown as { __harnessActionCalls?: number };
		const attrs = ['aria-checked', 'aria-pressed', 'aria-selected', 'aria-expanded', 'aria-disabled'];
		const aria = Array.from(
			root.querySelectorAll('[aria-checked],[aria-pressed],[aria-selected],[aria-expanded],[aria-disabled],input,button')
		)
			.map((el) => {
				const h = el as HTMLInputElement;
				return [h.tagName, h.id, ...attrs.map((a) => h.getAttribute(a) ?? ''), h.disabled ? '1' : '0', h.checked ? '1' : '0'].join(':');
			})
			.join('|');
		return `${win.__harnessActionCalls ?? 0}#${root.innerHTML.length}#${root.innerText}#${aria}`;
	}, rootSel);
}

async function dispatchClickInPage(
	page: Page,
	rootSel: string,
	click: UiStateReachClick
): Promise<{ ok: boolean; reason?: string }> {
	return page.evaluate(
		({ rSel, selector, nth, doubleClick, clickableSel }) => {
			const root = (document.querySelector(rSel) as HTMLElement | null) ?? document.body;
			const matches = Array.from(root.querySelectorAll(selector)) as HTMLElement[];
			if (!matches.length) return { ok: false, reason: `click on ${selector} ${nth} expected clickable element, found 0 elements` };
			const only = matches.length === 1 ? matches[0] : undefined;
			const target = only
				? only.matches(clickableSel) || only.tagName === 'INPUT'
					? only
					: (Array.from(only.querySelectorAll(clickableSel))[nth] as HTMLElement | undefined)
				: matches[nth];
			if (!target) return { ok: false, reason: `click on ${selector} ${nth} expected clickable target, found none` };
			const btn = target as HTMLButtonElement;
			if (btn.disabled || target.getAttribute('aria-disabled') === 'true') {
				return { ok: false, reason: `click on ${selector} ${nth} expected enabled target, found disabled` };
			}
			target.click();
			if (doubleClick && !btn.disabled && target.getAttribute('aria-disabled') !== 'true') target.click();
			return { ok: true };
		},
		{ rSel: rootSel, selector: click.selector, nth: click.nth ?? 0, doubleClick: Boolean(click.doubleClick), clickableSel: CLICKABLE_SEL }
	);
}

async function runClickStep(
	page: Page,
	rootSel: string,
	state: string,
	stepIdx: number,
	click: UiStateReachClick
): Promise<void> {
	const before = await readReachDomSnap(page, rootSel);
	const res = await dispatchClickInPage(page, rootSel, click);
	if (!res.ok) failReach(`${state}: step=click[${stepIdx}] ${res.reason}`);
	await page.waitForTimeout(50);
	const after = await readReachDomSnap(page, rootSel);
	if (after === before) {
		failReach(
			`${state}: step=click[${stepIdx}] click on ${click.selector} ${click.nth ?? 0} changed nothing (expected visible, ARIA, or action state change)`
		);
	}
}

export async function runReachStep(
	page: Page,
	rootSel: string,
	state: string,
	stepIdx: number,
	click: UiStateReachClick
): Promise<void> {
	if (click.press !== undefined) return runPressStep(page, rootSel, state, stepIdx, click);
	if (click.drag) return runDragStep(page, rootSel, state, stepIdx, click);
	if (click.fill !== undefined) return runFillStep(page, rootSel, state, stepIdx, click);
	return runClickStep(page, rootSel, state, stepIdx, click);
}
