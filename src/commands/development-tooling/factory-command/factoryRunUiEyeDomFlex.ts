import type { Page } from '@playwright/test';
import type { FlexItemSample, RenderedDomSnapshot } from './factoryRunUiEyeChecks.types';

/** Advisory layout hints for the eye-review judge (never hard stops). */
export function judgeLayoutHints(snap: RenderedDomSnapshot): string[] {
	const hints: string[] = [];
	const vp = `${snap.viewport.width}x${snap.viewport.height}`;
	for (const inp of snap.phoneDialogOffscreenInputs ?? []) {
		hints.push(
			`Phone dialog hint at ${vp}: required input ${inp.el} ("${inp.label}") extends below the visible dialog area without scrolling (bottom=${inp.bottom}px > visible=${inp.visibleBottom}px)`
		);
	}
	for (const p of snap.punctuationOnlyWrapLines ?? []) {
		hints.push(`Punctuation-only wrapped line hint at ${vp} on ${p.el} ("${p.text}"); keep punctuation attached to its preceding word`);
	}
	for (const t of snap.brokenTableIdentifiers ?? []) {
		hints.push(`Broken table identifier hint at ${vp} on ${t.el} ("${t.ident}"); identifier wraps mid-word while another column has ${t.spareColPx}px spare width`);
	}
	for (const l of snap.stretchedPhoneLabels ?? []) {
		hints.push(`Stretched non-control label hint at ${vp} on ${l.el} ("${l.text}", box=${l.boxH}px vs content=${l.contentH}px); only interactive controls need 44px touch targets`);
	}
	return hints;
}

function scoreFlexBlankSpaces(items: FlexItemSample[]) {
	const out: Array<{ el: string; text: string; boxH: number; contentH: number; flexBasis: string }> = [];
	for (const item of items) {
		if (out.length >= 4) break;
		if (item.minHeightPx > 0 || item.hasJustifyOrAspect || item.isScrollable || item.contentH <= 0) continue;
		if (item.boxH - item.contentH <= 48 || item.boxH <= item.contentH * 2) continue;
		const hasSizedBasis =
			item.flexBasis !== 'auto' && item.flexBasis !== '0px' && item.flexBasis !== '0%' && item.flexBasis !== 'content';
		if (!hasSizedBasis && !(item.isLeafText && item.flexGrow > 0)) continue;
		out.push({
			el: item.el,
			text: item.text.slice(0, 40),
			boxH: Math.round(item.boxH),
			contentH: Math.round(item.contentH),
			flexBasis: item.flexBasis
		});
	}
	return out;
}

async function collectFlexColumnItems(page: Page, part: string): Promise<FlexItemSample[]> {
	return page.evaluate((partName) => {
		const root =
			(document.querySelector(`[data-part="${CSS.escape(partName)}"]`) as HTMLElement | null) ??
			(document.querySelector('[data-page-slot]') as HTMLElement | null) ??
			document.body;
		const vis = (el: Element) => {
			const r = el.getBoundingClientRect();
			return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && r.width > 0 && r.height > 0;
		};
		const textHeight = (el: Element): number => {
			const rects = Array.from(el.childNodes)
				.filter((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim().length > 0)
				.flatMap((n) => {
					const r = document.createRange();
					r.selectNodeContents(n);
					return Array.from(r.getClientRects()).filter((g) => g.width > 0 && g.height > 0);
				});
			return rects.length ? Math.max(...rects.map((g) => g.bottom)) - Math.min(...rects.map((g) => g.top)) : 0;
		};
		const contentHeightOf = (el: Element): number => {
			const kids = Array.from(el.children).filter(vis);
			return kids.length
				? Math.max(...kids.map((k) => k.getBoundingClientRect().bottom)) - Math.min(...kids.map((k) => k.getBoundingClientRect().top))
				: textHeight(el);
		};
		const skipTags = new Set(['img', 'svg', 'canvas', 'video', 'iframe', 'textarea', 'input', 'select', 'hr']);
		const parents = Array.from(root.querySelectorAll('*')).filter((p) => {
			const pcs = getComputedStyle(p);
			return vis(p) && pcs.display.includes('flex') && pcs.flexDirection.startsWith('column');
		});
		return parents.flatMap((parent) =>
			Array.from(parent.children)
				.filter((c) => vis(c) && !skipTags.has(c.tagName.toLowerCase()) && !c.querySelector('img,svg,canvas,video,textarea'))
				.map((child) => {
					const cs = getComputedStyle(child), r = child.getBoundingClientRect();
					const padV = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0) + (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
					const cls = typeof (child as HTMLElement).className === 'string' ? (child as HTMLElement).className.trim().split(/\s+/)[0] : '';
					const hasAspect = Boolean(cs.aspectRatio && cs.aspectRatio !== 'auto');
					const centeredFlex = (cs.display.includes('flex') || cs.display.includes('grid')) && (cs.justifyContent === 'center' || cs.alignItems === 'center' || cs.justifyContent.startsWith('space-'));
					return {
						el: `<${child.tagName.toLowerCase()}${cls ? '.' + cls : ''}>`,
						text: ((child as HTMLElement).innerText ?? child.textContent ?? '').replace(/\s+/g, ' ').trim(),
						boxH: Math.max(0, r.height - padV),
						contentH: contentHeightOf(child),
						flexBasis: cs.flexBasis || 'auto',
						flexGrow: parseFloat(cs.flexGrow) || 0,
						minHeightPx: parseFloat(cs.minHeight) || 0,
						hasJustifyOrAspect: hasAspect || centeredFlex,
						isScrollable: cs.overflowY === 'auto' || cs.overflowY === 'scroll',
						isLeafText: child.children.length === 0
					};
				})
		);
	}, part);
}

async function collectPhoneDialogOffscreenInputs(page: Page, part: string) {
	return page.evaluate((partName) => {
		if (window.innerWidth > 640) return [];
		const root =
			(document.querySelector(`[data-part="${CSS.escape(partName)}"]`) as HTMLElement | null) ??
			(document.querySelector('[data-page-slot]') as HTMLElement | null) ??
			document.body;
		const vis = (el: Element) => {
			const r = el.getBoundingClientRect();
			return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && r.width > 0 && r.height > 0;
		};
		const clipBounds = (el: Element): { top: number; bottom: number } => {
			let top = 0, bottom = window.innerHeight;
			for (let cur = el.parentElement; cur; cur = cur.parentElement) {
				const oy = getComputedStyle(cur).overflowY;
				if (oy === 'auto' || oy === 'scroll' || oy === 'hidden' || oy === 'clip') {
					const cr = cur.getBoundingClientRect();
					top = Math.max(top, cr.top);
					bottom = Math.min(bottom, cr.bottom);
				}
			}
			return { top, bottom };
		};
		const dialogs = Array.from(root.querySelectorAll('[role="dialog"], dialog[open], [aria-modal="true"], .dialog, .sheet, .modal')).filter(vis);
		const out: Array<{ el: string; label: string; bottom: number; visibleBottom: number }> = [];
		for (const dlg of dialogs) {
			const inputs = Array.from(dlg.querySelectorAll('input[required], textarea[required], select[required], [aria-required="true"]')).filter(vis);
			for (const inp of inputs) {
				const r = inp.getBoundingClientRect();
				const bounds = clipBounds(inp);
				if (r.bottom > bounds.bottom + 2 || r.top < bounds.top - 2) {
					const cls = typeof (inp as HTMLElement).className === 'string' ? (inp as HTMLElement).className.trim().split(/\s+/)[0] : '';
					const label = inp.getAttribute('aria-label') || inp.getAttribute('name') || inp.id || inp.tagName.toLowerCase();
					out.push({ el: `<${inp.tagName.toLowerCase()}${cls ? '.' + cls : ''}>`, label, bottom: Math.round(r.bottom), visibleBottom: Math.round(bounds.bottom) });
					if (out.length >= 4) return out;
				}
			}
		}
		return out;
	}, part);
}

export async function collectFlexBlankAndDialogHintMetrics(page: Page, part: string) {
	const [flexItems, phoneDialogOffscreenInputs] = await Promise.all([
		collectFlexColumnItems(page, part),
		collectPhoneDialogOffscreenInputs(page, part)
	]);
	return {
		flexColumnBlankSpaces: scoreFlexBlankSpaces(flexItems),
		phoneDialogOffscreenInputs
	};
}
