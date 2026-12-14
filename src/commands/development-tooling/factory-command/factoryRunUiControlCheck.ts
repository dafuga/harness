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
		const controls = await listVisibleEnabledControls(page, rootSelector, maxControls);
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
			checked: controls.length,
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
