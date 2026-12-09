// @harness-uid u_kw7hf3onif
import type { ArtboardSize } from '../../../../packages/reports/src/utils/planning-collaboration/designCanvas.types';
import { isOverlayDesignTarget } from './designConcurrency';
import type { LayoutAsk } from './designFromReferences.types';
import { buildOverlayBaseCss } from './designOverlaySplit';
import type { ReferenceLayout } from './designReferenceArtboards.types';
import type { BoardSnapshot } from './designSelfCheckDefects.types';

/** Starter HTML/CSS skeleton with canonical light/dark tokens and centered/bottom-sheet overlay framing. */
export function overlayStarterSkeleton(
	target: string,
	layout: ReferenceLayout,
	size: ArtboardSize,
	themeTokensCss: string
): string {
	const name = target.replace(/^the page\s+/i, '').trim() || 'Dialog';
	const box = `${size.width}x${size.height}`;
	const baseCss = buildOverlayBaseCss(size, false, themeTokensCss);
	return [
		`Starter overlay HTML/CSS skeleton (keep :root light/dark tokens and .hx-overlay-scrim > [role="dialog"] framing intact; fill the real ${name} UI inside):`,
		`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="artboard-size" content="${box}"><title>${name}: ${layout}</title><style>`,
		baseCss,
		'.hx-dialog-header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding-bottom:14px;border-bottom:1px solid var(--hx-color-border)}',
		'.hx-dialog-actions{display:flex;align-items:center;justify-content:flex-end;gap:10px;padding-top:14px;border-top:1px solid var(--hx-color-border)}',
		'.hx-btn{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 16px;border-radius:10px;border:1px solid var(--hx-color-border-strong);background:var(--hx-color-control);color:var(--hx-color-text)}',
		'.hx-btn-primary{background:var(--hx-color-primary);color:var(--hx-color-primary-contrast);border-color:var(--hx-color-primary)}',
		`</style></head><body><div class="hx-overlay-scrim"><div role="dialog" aria-modal="true" aria-label="${name}"><!-- Fill real header, body, and footer actions --></div></div></body></html>`
	].join('\n');
}

/** Optional starter skeleton suffix for fresh standalone overlay draws. */
export function maybeOverlaySkeleton(
	ask: Pick<LayoutAsk, 'sharedShell' | 'fix' | 'existingHtml' | 'target' | 'layout'>,
	size: ArtboardSize,
	themeTokensCss?: string
): string {
	if (ask.sharedShell || ask.fix || ask.existingHtml || !themeTokensCss) return '';
	if (!isOverlayDesignTarget(ask.target)) return '';
	return '\n\n' + overlayStarterSkeleton(ask.target, ask.layout, size, themeTokensCss);
}

/** Concise measured DOM summary from a self-check snapshot for concrete fix-round guidance. */
export function measuredBoxesSummary(snapshot: BoardSnapshot | undefined): string | undefined {
	if (!snapshot) return undefined;
	const lines = [
		`Measured layout boxes (${snapshot.artboard} ${snapshot.width}x${snapshot.height}):`,
		`- Viewport: ${snapshot.width}x${snapshot.height}, bodyFont=${snapshot.bodyFontPx ?? 'n/a'}px, contentWidthRatio=${snapshot.contentWidthRatio?.toFixed(2) ?? 'n/a'}`
	];
	if (snapshot.topHeader) {
		const h = snapshot.topHeader;
		lines.push(`- Top header: x=${h.x}, y=${h.y}, w=${h.width}, h=${h.height}`);
	}
	if (snapshot.sidebar) {
		const s = snapshot.sidebar;
		lines.push(`- Sidebar: top=${s.top}, bottom=${s.bottom}, height=${s.height}`);
	}
	if (snapshot.actions.length) {
		lines.push(
			`- Actions (${snapshot.actions.length}): ${snapshot.actions.slice(0, 12).join(' | ')}`
		);
	}
	if (snapshot.statusChips.length || snapshot.topIconBadges.length) {
		lines.push(
			`- Status items: chips=${snapshot.statusChips.length}, topIconBadges=${snapshot.topIconBadges.length}, statusBlocks=${snapshot.statusBlocks.length}`
		);
	}
	return lines.join('\n');
}
