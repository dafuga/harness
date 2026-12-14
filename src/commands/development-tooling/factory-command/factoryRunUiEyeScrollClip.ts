import type { Page } from '@playwright/test';
import type {
	EyeReviewExpectation,
	HiddenScrollAreaRecord,
	RenderedDomSnapshot,
	UndersizedPhoneButtonRecord,
	VerticallyClippedBlockRecord
} from './factoryRunUiEyeChecks.types';

/** Collect scrollable containers hiding items below the fold without a visible hint, blocks clipping text vertically, and undersized phone buttons (<44px). */
export async function collectScrollAndBlockClipMetrics(page: Page, part: string): Promise<{
	hiddenScrollAreas: HiddenScrollAreaRecord[];
	verticallyClippedBlocks: VerticallyClippedBlockRecord[];
	undersizedPhoneButtons: UndersizedPhoneButtonRecord[];
}> {
	return page.evaluate((partName) => {
		const root =
			(document.querySelector(`[data-part="${CSS.escape(partName)}"]`) as HTMLElement | null) ??
			(document.querySelector('[data-page-slot]') as HTMLElement | null) ??
			document.body;
		const vis = (el: Element) => {
			const r = el.getBoundingClientRect();
			return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && r.width > 0 && r.height > 0;
		};
		const tagOf = (el: Element) => {
			const cls = typeof (el as HTMLElement).className === 'string' ? (el as HTMLElement).className.trim().split(/\s+/)[0] : '';
			return `${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}`;
		};
		const txt = (el: Element) => ((el as HTMLElement).innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim();

		const hiddenScrollAreas: HiddenScrollAreaRecord[] = [];
		const verticallyClippedBlocks: VerticallyClippedBlockRecord[] = [];
		const undersizedPhoneButtons: UndersizedPhoneButtonRecord[] = [];
		const isPhone = window.innerWidth <= 480;

		for (const el of Array.from(root.querySelectorAll('*')) as HTMLElement[]) {
			if (el === root || el === document.body || !vis(el)) continue;
			const cs = getComputedStyle(el);
			const oy = cs.overflowY;

			// 0. Undersized phone buttons (<44px height for any button, <44px width for icon/short-symbol buttons like < and >).
			if (isPhone && (el.tagName === 'BUTTON' || el.getAttribute('role') === 'button')) {
				const r = el.getBoundingClientRect();
				const labelText = txt(el);
				const aria = el.getAttribute('aria-label')?.trim() ?? '';
				const isIcon = labelText.length <= 2;
				if ((r.height < 43.5 || (isIcon && r.width < 43.5)) && undersizedPhoneButtons.length < 8) {
					undersizedPhoneButtons.push({
						el: tagOf(el),
						label: (labelText || aria || '(button)').slice(0, 32),
						width: Math.round(r.width),
						height: Math.round(r.height),
						isIcon
					});
				}
			}

			// 1. Scrollable container hiding items below the fold without a visible scroll/more hint.
			if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 12 && el.clientHeight > 40) {
				const cr = el.getBoundingClientRect();
				const items = Array.from(el.querySelectorAll('button, a, article, li, [data-run], [data-event], [role="listitem"]'))
					.filter((item) => item !== el && item.getBoundingClientRect().height > 4 && txt(item).length > 0);
				const hiddenItems = items.filter((item) => item.getBoundingClientRect().bottom > cr.bottom + 4);
				if (hiddenItems.length > 0) {
					const host = el.parentElement ?? el;
					const hintEl = host.querySelector('[data-scroll-hint], [class*="scroll-hint"]');
					const hostText = txt(host);
					const hasHint =
						Boolean(hintEl && vis(hintEl)) ||
						/\b(?:scroll for|more below|show more|\d+ more)\b/i.test(hostText);
					if (!hasHint && hiddenScrollAreas.length < 5) {
						hiddenScrollAreas.push({
							el: tagOf(el),
							hiddenCount: hiddenItems.length,
							totalCount: items.length,
							scrollH: Math.round(el.scrollHeight),
							clientH: Math.round(el.clientHeight),
							sampleText: txt(hiddenItems[0]).slice(0, 48)
						});
					}
				}
				continue;
			}

			// 2. Non-scrollable block clipping text vertically (e.g. short calendar event block cutting title in half).
			if ((oy === 'hidden' || oy === 'clip') && el.clientHeight > 0 && el.clientHeight < 200) {
				if (cs.whiteSpace === 'nowrap' && cs.textOverflow === 'ellipsis') continue;
				if (el.scrollHeight > el.clientHeight + 3) {
					const text = txt(el);
					if (text.length >= 3 && verticallyClippedBlocks.length < 5) {
						verticallyClippedBlocks.push({
							el: tagOf(el),
							text: text.slice(0, 60),
							scrollH: Math.round(el.scrollHeight),
							clientH: Math.round(el.clientHeight)
						});
					}
				}
			}
		}
		return { hiddenScrollAreas, verticallyClippedBlocks, undersizedPhoneButtons };
	}, part);
}

/** Audit hidden scroll-area content, vertically clipped text blocks, and undersized phone buttons (<44px). */
export function auditScrollAndBlockClipIssues(
	snap: RenderedDomSnapshot,
	_spec: EyeReviewExpectation | undefined,
	vp: string
): string[] {
	const issues: string[] = [];
	for (const area of snap.hiddenScrollAreas ?? []) {
		const sample = area.sampleText ? ` (e.g. "${area.sampleText}")` : '';
		issues.push(
			`Content hidden in scroll area <${area.el}> at ${vp}: ${area.hiddenCount} of ${area.totalCount} items sit below the fold${sample} (${area.clientH}px visible of ${area.scrollH}px) without a visible scroll hint; show the active range without clipping or add a visible scroll/more hint`
		);
	}
	for (const blk of snap.verticallyClippedBlocks ?? []) {
		issues.push(
			`Text cut off vertically in <${blk.el}> at ${vp} ("${blk.text.slice(0, 48)}"): content height ${blk.scrollH}px exceeds box height ${blk.clientH}px; increase block min-height or row height so all text fits`
		);
	}
	if (snap.viewport.width <= 480) {
		for (const btn of snap.undersizedPhoneButtons ?? []) {
			const need = btn.isIcon ? '44x44px' : '44px high';
			issues.push(
				`Phone button too small on <${btn.el}> at ${vp} ("${btn.label}", ${btn.width}x${btn.height}px): interactive buttons must be at least ${need} on phone`
			);
		}
	}
	return issues;
}
