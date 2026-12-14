import type { Page } from '@playwright/test';
import type { ControlDescriptor, DeadControlFinding } from './factoryRunUiControlCheck.types';

export async function listVisibleEnabledControls(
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
				if (!vis(el) || (el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') continue;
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

export async function checkSelectionGroups(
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
				const deadControls: Array<{ tag: 'button' | 'a'; label: string; selector: string; reason: string }> = [];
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
					if (selected.length === 0 || selected.length > 1) {
						deadControls.push({
							tag: 'button',
							label: groupLabel,
							selector: `[role="${group.getAttribute('role')}"]`,
							reason:
								selected.length === 0
									? 'no initial selection (expected exactly 1 selected member, found 0)'
									: `multiple initial selections (expected exactly 1 selected member, found ${selected.length})`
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
