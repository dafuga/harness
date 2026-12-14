// @harness-uid u_kw7hf3onif
// Rendered dead-control verification for UI part tester and acceptance scripts.
// Clicks every visible, enabled button and link and requires an observable effect:
// navigation, a network request (stubbed/offline), a bound action callback call,
// or a visible DOM / ARIA state change.
import type { Page } from '@playwright/test';

export type DeadControlFinding = {
	tag: 'button' | 'a';
	label: string;
	selector: string;
	reason: string;
};

export type InteractiveControlCheckResult = {
	checked: number;
	deadControls: DeadControlFinding[];
	durationMs: number;
};

export type VerifyInteractiveControlsOptions = {
	rootSelector?: string;
	part?: string;
	reloadUrl?: string;
	maxControls?: number;
	settleMs?: number;
};

type ControlDescriptor = {
	index: number;
	tag: 'button' | 'a';
	label: string;
	selector: string;
	href: string;
};

function resolveRootSelector(options: VerifyInteractiveControlsOptions): string {
	if (options.rootSelector) return options.rootSelector;
	if (options.part) return `[data-part="${options.part.replaceAll('"', '\\"')}"]`;
	return '[data-page-slot], [data-part], main, body';
}

async function listVisibleEnabledControls(
	page: Page,
	rootSelector: string,
	maxControls: number
): Promise<ControlDescriptor[]> {
	return page.evaluate(
		({ sel, limit }) => {
			const root = (document.querySelector(sel) as HTMLElement | null) ?? document.body;
			const vis = (el: Element) => {
				const r = el.getBoundingClientRect();
				return (
					el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) &&
					r.width > 0 &&
					r.height > 0
				);
			};
			const txt = (el: Element) =>
				(
					(el as HTMLElement).innerText ??
					el.getAttribute('aria-label') ??
					el.getAttribute('title') ??
					el.textContent ??
					''
				)
					.replace(/\s+/g, ' ')
					.trim();
			const out: ControlDescriptor[] = [];
			const seenKeys = new Set<string>();
			const nodes = Array.from(root.querySelectorAll('button, a'));
			for (let i = 0; i < nodes.length && out.length < limit; i += 1) {
				const el = nodes[i] as HTMLElement;
				if (!vis(el)) continue;
				if ((el as HTMLButtonElement).disabled) continue;
				if (el.getAttribute('aria-disabled') === 'true') continue;
				const tag = el.tagName.toLowerCase() as 'button' | 'a';
				const label = txt(el) || el.getAttribute('aria-label') || el.id || tag;
				const idPart = el.id ? `#${el.id}` : '';
				const cls =
					typeof el.className === 'string' && el.className.trim()
						? `.${el.className.trim().split(/\s+/)[0]}`
						: '';
				const actionAttr = el.getAttribute('data-action');
				const selector = `${tag}${idPart || cls}${actionAttr ? `[data-action="${actionAttr}"]` : ''}`;
				const href = tag === 'a' ? (el.getAttribute('href') ?? '').trim() : '';
				// Deduplicate identical repeated card controls beyond the first instance to keep checks fast.
				const dedupKey = `${tag}|${label}|${href}|${selector}`;
				if (seenKeys.has(dedupKey)) continue;
				seenKeys.add(dedupKey);
				out.push({ index: i, tag, label, selector, href });
			}
			return out;
		},
		{ sel: rootSelector, limit: maxControls }
	);
}

async function checkSelectionGroups(
	page: Page,
	rootSelector: string,
	settleMs: number
): Promise<{ checked: number; handledIndices: number[]; deadControls: DeadControlFinding[] }> {
	return page.evaluate(
		({ sel, settle }) =>
			new Promise<{
				checked: number;
				handledIndices: number[];
				deadControls: Array<{ tag: 'button' | 'a'; label: string; selector: string; reason: string }>;
			}>(async (resolve) => {
				const root = (document.querySelector(sel) as HTMLElement | null) ?? document.body;
				const vis = (el: Element) => {
					const r = el.getBoundingClientRect();
					return (
						el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) &&
						r.width > 0 &&
						r.height > 0
					);
				};
				const txt = (el: Element) =>
					((el as HTMLElement).innerText ?? el.getAttribute('aria-label') ?? el.textContent ?? '')
						.replace(/\s+/g, ' ')
						.trim();
				const isSelected = (el: Element) =>
					el.getAttribute('aria-pressed') === 'true' ||
					el.getAttribute('aria-selected') === 'true' ||
					(el.hasAttribute('aria-current') && el.getAttribute('aria-current') !== 'false');
				const isToggleControl = (el: Element) =>
					el.hasAttribute('aria-pressed') ||
					el.hasAttribute('aria-selected') ||
					el.hasAttribute('aria-current') ||
					el.getAttribute('role') === 'tab';

				const allNodes = Array.from(root.querySelectorAll('button, a'));
				const nodeIndex = new Map(allNodes.map((n, i) => [n, i]));
				const handledIndices: number[] = [];
				const deadControls: Array<{
					tag: 'button' | 'a';
					label: string;
					selector: string;
					reason: string;
				}> = [];
				let checked = 0;

				const groups = Array.from(root.querySelectorAll('[role="group"], [role="tablist"]')).filter(vis);
				const wait = () => new Promise((r) => setTimeout(r, settle));

				for (const group of groups) {
					const members = Array.from(group.querySelectorAll('button, a')).filter(
						(el) =>
							vis(el) &&
							!(el as HTMLButtonElement).disabled &&
							el.getAttribute('aria-disabled') !== 'true' &&
							isToggleControl(el)
					) as HTMLElement[];
					if (members.length < 2) continue;
					for (const m of members) {
						const idx = nodeIndex.get(m);
						if (idx !== undefined) handledIndices.push(idx);
					}
					checked += members.length;
					const groupLabel =
						group.getAttribute('aria-label') ||
						members.map((m) => txt(m)).filter(Boolean).join('/') ||
						group.getAttribute('role') ||
						'group';
					const selected = members.filter(isSelected);
					if (selected.length === 0) {
						deadControls.push({
							tag: 'button',
							label: groupLabel,
							selector: `[role="${group.getAttribute('role')}"]`,
							reason: 'no initial selection (expected exactly 1 selected member, found 0)'
						});
						continue;
					}
					if (selected.length > 1) {
						deadControls.push({
							tag: 'button',
							label: groupLabel,
							selector: `[role="${group.getAttribute('role')}"]`,
							reason: `multiple initial selections (expected exactly 1 selected member, found ${selected.length})`
						});
						continue;
					}
					const initial = selected[0];
					const unselected = members.find((m) => m !== initial);
					if (!unselected) continue;
					unselected.click();
					await wait();
					if (!isSelected(unselected) || isSelected(initial)) {
						deadControls.push({
							tag: unselected.tagName.toLowerCase() as 'button' | 'a',
							label: txt(unselected) || groupLabel,
							selector: unselected.id ? `${unselected.tagName.toLowerCase()}#${unselected.id}` : unselected.tagName.toLowerCase(),
							reason: `clicking unselected member in group "${groupLabel}" did not change selection`
						});
						continue;
					}
					initial.click();
					await wait();
					if (!isSelected(initial) || isSelected(unselected)) {
						deadControls.push({
							tag: initial.tagName.toLowerCase() as 'button' | 'a',
							label: txt(initial) || groupLabel,
							selector: initial.id ? `${initial.tagName.toLowerCase()}#${initial.id}` : initial.tagName.toLowerCase(),
							reason: `clicking back to "${txt(initial)}" in group "${groupLabel}" did not restore selection`
						});
					}
				}
				resolve({ checked, handledIndices, deadControls });
			}),
		{ sel: rootSelector, settle: settleMs }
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
			const probe = await page.evaluate(
				({ sel, idx, settle }) =>
					new Promise<{
						found: boolean;
						effect: boolean;
						domMutated: boolean;
					}>((resolve) => {
						const root = (document.querySelector(sel) as HTMLElement | null) ?? document.body;
						const nodes = Array.from(root.querySelectorAll('button, a'));
						const el = nodes[idx] as HTMLElement | undefined;
						if (!el || !el.isConnected) {
							resolve({ found: false, effect: true, domMutated: false });
							return;
						}
						// An already-selected standalone toggle/tab doing nothing on click is valid.
						if (
							el.getAttribute('aria-pressed') === 'true' ||
							el.getAttribute('aria-selected') === 'true' ||
							(el.hasAttribute('aria-current') && el.getAttribute('aria-current') !== 'false')
						) {
							resolve({ found: true, effect: true, domMutated: false });
							return;
						}
						const stateAttrs = [
							'aria-expanded',
							'aria-pressed',
							'aria-selected',
							'aria-checked',
							'aria-current',
							'open',
							'disabled',
							'data-state'
						];
						const stateSig = () => {
							const parts: string[] = [];
							for (const node of Array.from(root.querySelectorAll('*'))) {
								const vals = stateAttrs
									.map((a) => node.getAttribute(a))
									.filter((v) => v !== null);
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
							const domMutated =
								afterText !== beforeText || afterCount !== beforeCount || afterState !== beforeState;
							const effect =
								afterCalls > beforeCalls ||
								nativeNav ||
								afterHref !== beforeHref ||
								domMutated;
							resolve({ found: true, effect, domMutated: domMutated || afterHref !== beforeHref });
						}, settle);
					}),
				{ sel: rootSelector, idx: ctrl.index, settle: settleMs }
			);
			const reqAfter = requestCount;
			const hadEffect = probe.effect || reqAfter > reqBefore;
			if (probe.found && !hadEffect) {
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
