// @harness-uid u_kw7hf3onif
// Rendered dead-control verification for UI part tester and acceptance scripts.
import type { Page } from '@playwright/test';
import type {
	DeadControlFinding,
	InteractiveControlCheckResult,
	VerifyInteractiveControlsOptions
} from './factoryRunUiControlCheck.types';
import { checkSelectionGroups, listVisibleEnabledControls } from './factoryRunUiControlGroups';

export type {
	DeadControlFinding,
	InteractiveControlCheckResult,
	VerifyInteractiveControlsOptions
} from './factoryRunUiControlCheck.types';

function resolveRootSelector(options: VerifyInteractiveControlsOptions): string {
	if (options.rootSelector) return options.rootSelector;
	if (options.part) return `[data-part="${options.part.replaceAll('"', '\\"')}"]`;
	return '[data-page-slot], [data-part], main, body';
}

async function probeSingleControl(
	page: Page,
	rootSelector: string,
	idx: number,
	settleMs: number
): Promise<{ found: boolean; effect: boolean; domMutated: boolean }> {
	return page.evaluate(
		({ sel, idx: controlIdx, settle }) =>
			new Promise<{ found: boolean; effect: boolean; domMutated: boolean }>((resolve) => {
				const root = (document.querySelector(sel) as HTMLElement | null) ?? document.body;
				const nodes = Array.from(root.querySelectorAll('button, a'));
				const el = nodes[controlIdx] as HTMLElement | undefined;
				if (!el || !el.isConnected) {
					resolve({ found: false, effect: true, domMutated: false });
					return;
				}
				if (
					el.getAttribute('aria-pressed') === 'true' ||
					el.getAttribute('aria-selected') === 'true' ||
					(el.hasAttribute('aria-current') && el.getAttribute('aria-current') !== 'false')
				) {
					resolve({ found: true, effect: true, domMutated: false });
					return;
				}
				const stateAttrs = ['aria-expanded', 'aria-pressed', 'aria-selected', 'aria-checked', 'aria-current', 'open', 'disabled', 'data-state'];
				const stateSig = () => {
					const parts: string[] = [];
					for (const node of Array.from(root.querySelectorAll('*'))) {
						const vals = stateAttrs.map((a) => node.getAttribute(a)).filter((v) => v !== null);
						if (vals.length) parts.push(`${node.tagName}:${vals.join(',')}`);
						if (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement || node instanceof HTMLSelectElement) {
							parts.push(`val:${node.value}`);
						}
					}
					return parts.join('|');
				};
				const win = window as unknown as { __harnessActionCalls?: number };
				const beforeCalls = win.__harnessActionCalls ?? 0;
				const beforeHref = window.location.href;
				const beforeText = root.innerText;
				const beforeCount = root.querySelectorAll('*').length;
				const beforeState = stateSig();
				let nativeNav = false;
				const onClick = (ev: MouseEvent) => {
					const anchor = (ev.target as Element | null)?.closest('a[href]');
					if (anchor && !ev.defaultPrevented) {
						const rawHref = (anchor.getAttribute('href') ?? '').trim();
						if (rawHref && rawHref !== '#' && !/^javascript:/i.test(rawHref)) {
							nativeNav = true;
							ev.preventDefault();
						}
					}
				};
				document.addEventListener('click', onClick, false);
				try {
					el.click();
				} finally {
					document.removeEventListener('click', onClick, false);
				}
				setTimeout(() => {
					const afterCalls = win.__harnessActionCalls ?? 0;
					const afterHref = window.location.href;
					const afterText = root.innerText;
					const afterCount = root.querySelectorAll('*').length;
					const afterState = stateSig();
					const domMutated = afterText !== beforeText || afterCount !== beforeCount || afterState !== beforeState;
					const effect = afterCalls > beforeCalls || nativeNav || afterHref !== beforeHref || domMutated;
					resolve({ found: true, effect, domMutated: domMutated || afterHref !== beforeHref });
				}, settle);
			}),
		{ sel: rootSelector, idx, settle: settleMs }
	);
}

/**
 * Click every visible, enabled button and link once and require an observable effect:
 * navigation, a network request (stubbed), a bound action callback call, or a visible/ARIA state change.
 */
export async function verifyInteractiveControls(
	page: Page,
	options: VerifyInteractiveControlsOptions = {}
): Promise<InteractiveControlCheckResult> {
	const startedAt = Date.now();
	const rootSelector = resolveRootSelector(options);
	const maxControls = options.maxControls ?? 20;
	const settleMs = options.settleMs ?? 30;
	const deadControls: DeadControlFinding[] = [];
	let requestCount = 0;
	const onRequest = () => {
		requestCount += 1;
	};
	page.on('request', onRequest);
	try {
		if (options.reloadUrl) {
			await page.goto(options.reloadUrl, { waitUntil: 'load' });
			await page.waitForTimeout(50);
		}
		const groupRes = await checkSelectionGroups(page, rootSelector, settleMs);
		deadControls.push(...groupRes.deadControls);
		const handledSet = new Set(groupRes.handledIndices);
		const controls = (await listVisibleEnabledControls(page, rootSelector, maxControls)).filter(
			(ctrl) => !handledSet.has(ctrl.index)
		);
		for (const ctrl of controls) {
			const reqBefore = requestCount;
			const probe = await probeSingleControl(page, rootSelector, ctrl.index, settleMs);
			if (probe.found && !(probe.effect || requestCount > reqBefore)) {
				deadControls.push({
					tag: ctrl.tag,
					label: ctrl.label,
					selector: ctrl.selector,
					reason: 'no navigation, request, action callback, or visible/ARIA state change'
				});
			}
			if (probe.domMutated && options.reloadUrl) {
				await page.goto(options.reloadUrl, { waitUntil: 'load' });
				await page.waitForTimeout(30);
			}
		}
		return {
			checked: groupRes.checked + controls.length,
			deadControls,
			durationMs: Date.now() - startedAt
		};
	} finally {
		page.off('request', onRequest);
	}
}

export function formatDeadControlIssues(result: InteractiveControlCheckResult): string[] {
	return result.deadControls.map(
		(ctrl) =>
			`Dead control: enabled <${ctrl.tag}> "${ctrl.label.slice(0, 40)}" (${ctrl.selector}) did nothing when clicked (${ctrl.reason})`
	);
}
