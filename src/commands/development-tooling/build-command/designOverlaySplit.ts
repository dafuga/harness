// @harness-uid u_kw7hf3onif
import type { ArtboardSize } from '../../../../packages/reports/src/utils/planning-collaboration/designCanvas.types';
import { isOverlayDesignTarget } from './designConcurrency';
import type { LayoutAsk } from './designFromReferences.types';
import type { DesignSectionSpec } from './designSectionSplit.types';
import { loadThemeTokens } from './designSharedShellTokens';

const overlayFallbackTokensCss = `:root{color-scheme:light;--hx-color-primary:#755200;--hx-color-primary-fill:#f3c33b;--hx-color-primary-contrast:#ffffff;--hx-color-error:#ad434b;--hx-color-error-fill:#d9373f;--hx-color-on-error:#ffffff;--hx-color-background:#f2efe3;--hx-color-surface:#f2f5fa;--hx-color-surface-raised:#e4e8ed;--hx-color-surface-card:#fafcfe;--hx-color-surface-card-line:#cfd6e0;--hx-color-control:#ffffff;--hx-color-text:#0d1a26;--hx-color-text-supporting:#3b4650;--hx-color-text-muted:#56606a;--hx-color-border:#d2d6dc;--hx-color-border-strong:#b2b8bf;--hx-color-selected:#0d1a2614;--hx-gutter:16px;--hx-border-thin:1px;--hx-font-family-body:Inter,ui-sans-serif,system-ui,sans-serif;--hx-font-family-heading:Inter,ui-sans-serif,system-ui,sans-serif}
:root[data-theme="dark"]{color-scheme:dark;--hx-color-primary:#f3c33b;--hx-color-primary-fill:#f3c33b;--hx-color-primary-contrast:#0d1a26;--hx-color-error:#f2545b;--hx-color-error-fill:#f2545b;--hx-color-on-error:#0d1a26;--hx-color-background:#0d1a26;--hx-color-surface:#101f2d;--hx-color-surface-raised:#14273a;--hx-color-surface-card:#14273a;--hx-color-surface-card-line:#2c4259;--hx-color-control:#14273a;--hx-color-text:#f2f5fa;--hx-color-text-supporting:#cbd5e1;--hx-color-text-muted:#8fa1b8;--hx-color-border:#1f3144;--hx-color-border-strong:#2c4259;--hx-color-selected:#f2f5fa14}`;

/** Whether an artboard outline title or target names an overlay modal, dialog, sheet, or drawer. */
export function isOverlayArtboardTitle(title: string, explicit?: boolean): boolean {
	if (explicit !== undefined) return explicit;
	const head = title.split(':')[0]?.trim() ?? title;
	return isOverlayDesignTarget(head);
}

/** Strips nested `role="dialog"`, `aria-modal`, and resting-button `disabled` attributes from overlay sections. */
export function sanitizeOverlaySectionHtml(html: string): string {
	return html
		.replace(/\s+role\s*=\s*(?:"dialog"|'dialog')/gi, '')
		.replace(/\s+aria-modal\s*=\s*(?:"[^"]*"|'[^']*')/gi, '')
		.replace(/<button\b[^>]*>/gi, (tag) =>
			tag
				.replace(/\s+disabled(?:=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?(?=[\s/>])/gi, '')
				.replace(/\s+aria-disabled\s*=\s*(?:"true"|'true')/gi, '')
		);
}

/** Neutralizes `position: fixed; inset: 0` on child section wrappers when multiple overlay sections share one shell. */
export function sanitizeOverlaySectionCss(css: string, sectionCount: number): string {
	if (sectionCount <= 1) return css;
	return css
		.replace(/\bposition\s*:\s*fixed\b/gi, 'position: relative')
		.replace(/\binset\s*:\s*0(?:px)?\b/gi, 'inset: auto');
}

/** Strips `--hx-color-*` redefinitions from `:root` blocks in standalone overlay `sharedCss` so canonical contrast tokens win. */
export function sanitizeOverlaySharedCss(css: string): string {
	return css.replace(/:root(?:\[[^\]]*\])?\s*\{[^}]*\}/gi, (block) =>
		block.replace(/--hx-color-[\w-]+\s*:[^;{}]+;?/gi, '')
	);
}

/** Base responsive scrim and single-card/bottom-sheet framing CSS for standalone overlay artboards. */
export function buildOverlayBaseCss(
	size: ArtboardSize,
	hasSharedShell: boolean,
	themeTokensCss?: string
): string {
	const isPhone = size.width <= 480;
	const resolvedTokens = themeTokensCss?.trim() ? themeTokensCss : overlayFallbackTokensCss;
	const tokens = hasSharedShell ? '' : resolvedTokens;
	const justify = isPhone ? 'flex-end' : 'center';
	const pad = isPhone ? '24px 0 0' : '24px';
	const radius = isPhone ? '20px 20px 0 0' : '16px';
	const maxW = isPhone ? '100%' : '680px';
	const frame =
		`body{margin:0;background:var(--hx-color-background);color:var(--hx-color-text);font-family:var(--hx-font-family-body,system-ui,sans-serif)}` +
		`.hx-overlay-scrim{box-sizing:border-box;width:100%;min-height:${size.height}px;display:flex;flex-direction:column;justify-content:${justify};align-items:center;padding:${pad};background:color-mix(in srgb,var(--hx-color-background) 82%,#000 18%)}` +
		`.hx-overlay-scrim>[role="dialog"]{box-sizing:border-box;width:100%;max-width:${maxW};height:auto !important;min-height:0 !important;flex:0 0 auto !important;display:flex;flex-direction:column;gap:20px !important;justify-content:flex-start !important;align-items:stretch !important;background:var(--hx-color-surface-card) !important;color:var(--hx-color-text);border:1px solid var(--hx-color-border) !important;border-radius:${radius};padding:24px;box-shadow:0 16px 40px rgba(13,26,38,0.18)}` +
		`.hx-overlay-scrim>[role="dialog"] :is(input,select,textarea,[role="listbox"],[role="option"]:not([aria-selected="true"]),[aria-haspopup="listbox"]){border-color:color-mix(in srgb,var(--hx-color-text) 46%,var(--hx-color-surface-card)) !important}` +
		`.hx-overlay-scrim>[role="dialog"] [role="option"][aria-selected="true"]{border-color:var(--hx-color-primary) !important}`;
	return [tokens, frame].filter(Boolean).join('\n');
}

export function firstWrapperClass(body: string): string {
	const trimmed = body.trim();
	const inner =
		/^<div\b[^>]*\bclass=["']hx-overlay-scrim["'][^>]*>\s*<(?:div|main|section)\b[^>]*\bclass=["']([^"']+)["']/i.exec(
			trimmed
		);
	if (inner) return inner[1].trim().split(/\s+/)[0];
	const m = /^<(?:div|main|section)\b[^>]*\bclass=["']([^"']+)["']/i.exec(trimmed);
	return m ? m[1].trim().split(/\s+/)[0] : 'hx-page';
}

/** Unwraps up to 3 nested single-child container layers (such as `.hx-overlay-scrim > .had-dialog`). */
export function unwrapNestedContainers(
	body: string,
	blocksOf: (markup: string) => string[]
): { pageClass: string; inner: string } {
	let current = body.trim();
	let pageClass = firstWrapperClass(current);
	for (let depth = 0; depth < 3; depth++) {
		const open = /^<(div|main|section)\b[^>]*>/i.exec(current);
		if (!open) break;
		const closeTag = `</${open[1].toLowerCase()}>`;
		if (!current.toLowerCase().endsWith(closeTag)) break;
		const cls = firstWrapperClass(current);
		if (cls !== 'hx-page' && cls !== 'hx-overlay-scrim') pageClass = cls;
		const next = current.slice(open[0].length, current.length - closeTag.length).trim();
		const innerBlocks = blocksOf(next);
		if (!innerBlocks.length) break;
		current = next;
		if (innerBlocks.length >= 2) break;
	}
	return { pageClass, inner: current };
}

function tokenNamesFromCss(css: string): string[] {
	const names = new Set<string>();
	for (const [, name] of css.matchAll(/(?:^|[;{\s"'])(--[\w-]+)\s*:/g)) names.add(name);
	return [...names].sort();
}

/** Resolves allowed `--hx-*` token names and standalone overlay `:root` token CSS. */
export async function resolveOverlayDesignTokens(
	ask: LayoutAsk
): Promise<{ allowedTokens: string[]; themeTokensCss?: string }> {
	if (ask.sharedShell) {
		return {
			allowedTokens: tokenNamesFromCss(
				`${ask.sharedShell.lightTokensCss}\n${ask.sharedShell.darkTokensCss}`
			)
		};
	}
	if (!isOverlayDesignTarget(ask.target)) return { allowedTokens: [] };
	const tokens = await loadThemeTokens(ask.root);
	const themeTokensCss = `${tokens.light}\n${tokens.dark}`;
	return { allowedTokens: tokenNamesFromCss(themeTokensCss), themeTokensCss };
}

/** Resolves allowed `--hx-*` token names from either the shared Hub shell or repo token files for standalone overlays. */
export async function resolveAllowedDesignTokens(ask: LayoutAsk): Promise<string[]> {
	return (await resolveOverlayDesignTokens(ask)).allowedTokens;
}

export function inferSectionKind(id: string, html: string): DesignSectionSpec['kind'] {
	const hay = `${id} ${html.slice(0, 120)}`.toLowerCase();
	if (/<header\b|header|topbar/.test(hay)) return 'header';
	if (/action|toolbar|button-row|footer/.test(hay)) return 'actions';
	if (/status|summary/.test(hay)) return 'status';
	if (/grid|list|table|rows|cards/.test(hay)) return 'list';
	if (/dialog|modal/.test(hay)) return 'dialog';
	return 'main';
}

export function labelSectionBlock(html: string, index: number): { id: string; title: string } {
	const aria = /aria-label=["']([^"']+)["']/i.exec(html)?.[1];
	const heading = /<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/i
		.exec(html)?.[1]
		?.replace(/<[^>]+>/g, '')
		.trim();
	const tag = /^<([a-zA-Z][\w-]*)/.exec(html)?.[1]?.toLowerCase() ?? 'section';
	const title = ([aria, heading].find((v) => Boolean(v?.trim())) ?? `${tag} ${index + 1}`).slice(
		0,
		72
	);
	const slug = title
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '')
		.slice(0, 28);
	return { id: slug || `section-${index}`, title };
}

export function packSectionBlocks(blocks: string[], maxSections: number): string[] {
	if (blocks.length <= maxSections) return blocks;
	const perGroup = Math.ceil(blocks.length / maxSections);
	const packed: string[] = [];
	for (let i = 0; i < blocks.length; i += perGroup)
		packed.push(blocks.slice(i, i + perGroup).join('\n'));
	return packed;
}
