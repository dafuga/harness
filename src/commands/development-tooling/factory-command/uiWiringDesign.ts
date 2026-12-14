// @harness-uid u_kw7hf3onif
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { resolveDesignArtboards } from './uiWiringArtboards';
import { designViewportSchema, type UiWiringDesignViewport } from './uiWiringDesign.types';
import { extractBalancedBlock, isShellTarget } from './uiWiringDesignFraming';
import type { ViewViewport } from './uiWiringViews.types';

export { designViewportSchema, type UiWiringDesignViewport } from './uiWiringDesign.types';
export { designFramingIssues, designPromptSection, stripPageRootFramePadding } from './uiWiringDesignFraming';

const VIEWPORTS: readonly ViewViewport[] = ['desktop', 'tablet', 'phone'];

function extractStyleText(html: string): string {
	const styles: string[] = [];
	const re = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
	for (let match = re.exec(html); match; match = re.exec(html)) styles.push(match[1]);
	return styles.join('\n').trim();
}

function normalizeFontInherit(css: string): string {
	return css.replace(
		/font\s*:\s*(\d+)\s+([0-9.]+px)(?:\/([0-9.]+))?\s+inherit\b/gi,
		(_m, w: string, sz: string, lh?: string) => `font-weight:${w};font-size:${sz};${lh ? `line-height:${lh};` : ''}font-family:inherit`
	);
}

function normalizeShellCss(style: string): string {
	const promoted = style
		.replace(/html\s*,\s*body\s*\{([^}]*)\}/gi, (_m, body: string) => {
			const cleaned = body.replace(/(?:^|;)\s*(?:width|height)\s*:\s*\d+px\s*/gi, '').replace(/^;/, '');
			return `.shell{width:100%;min-height:100vh;height:100dvh;${cleaned}}`;
		})
		.replace(/(\.shell\s*\{[^}]*?)height\s*:\s*100%/gi, '$1min-height:100vh;height:100dvh')
		.replace(/(^|[},;\n]\s*)\.(scope-btn|acct-btn|chief-btn)(?=[\s{[:.])/g, '$1.shell button.$2')
		.replace(/(\.shell button\.(?:scope-btn|acct-btn|chief-btn)\s*\{)/g, '$1appearance:none;')
		.replace(/(^|[},;\n]\s*)\.topbar(?=\s*\{)/g, '$1.shell header.topbar')
		.replace(/(\.shell header\.topbar\s*\{)(?![^}]*min-height)/g, '$1min-height:0;');
	return normalizeFontInherit(promoted);
}

function extractScopedPageCss(style: string): string {
	const blocks: string[] = [];
	const re = /@scope\s*\(\s*\.design-page\s*\)\s*\{/gi;
	let match: RegExpExecArray | null;
	while ((match = re.exec(style)) !== null) {
		const block = extractBalancedBlock(style, match.index + match[0].length - 1);
		if (block) {
			blocks.push(block.inner);
			re.lastIndex = block.end;
		}
	}
	return normalizeFontInherit(blocks.length ? blocks.join('\n').trim() : style.trim());
}

function stripScopedPageCss(style: string): string {
	let out = '';
	let cursor = 0;
	const re = /@scope\s*\(\s*\.design-page\s*\)\s*\{/gi;
	let match: RegExpExecArray | null;
	while ((match = re.exec(style)) !== null) {
		out += style.slice(cursor, match.index);
		const block = extractBalancedBlock(style, match.index + match[0].length - 1);
		cursor = block ? block.end : style.length;
		re.lastIndex = cursor;
	}
	out += style.slice(cursor);
	return normalizeShellCss(
		out
			.replace(/\.content\.design-page[^{]*\{[^}]*\}/g, '')
			.replace(/\.(?:preview-head|preview-grid|pcard(?:-hi)?|plbl|pbtn(?:-gold)?)[^{]*\{[^}]*\}/g, '')
			.replace(/\n{3,}/g, '\n\n')
			.trim()
	);
}

function extractTagSubtree(html: string, start: number, tag: string): string | undefined {
	const tagRe = new RegExp(`<(\\/)?${tag}\\b[^>]*>`, 'gi');
	tagRe.lastIndex = start;
	let depth = 0;
	for (let match = tagRe.exec(html); match; match = tagRe.exec(html)) {
		depth += match[1] ? -1 : 1;
		if (depth === 0) return html.slice(start, match.index + match[0].length).trim();
	}
	return undefined;
}

function extractPageHtml(html: string): string {
	if (!/\b(?:hh-topbar|hs-sidebar)\b/i.test(html)) {
		const container = /<div\b[^>]*(?:class="[^"]*\bdesign-page\b[^"]*"|data-page-content=)[^>]*>/i.exec(html);
		if (container) {
			const subtree = extractTagSubtree(html, container.index, 'div');
			if (subtree) {
				const inner = subtree.slice(container[0].length, subtree.length - '</div>'.length).trim();
				return inner || subtree;
			}
		}
		const main = /<main\b[^>]*>[\s\S]*?<\/main>/i.exec(html);
		if (main) return main[0].trim();
	}
	const body = /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(html);
	return (body ? body[1] : html).trim();
}

function extractShellHtml(html: string): string {
	const body = /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(html);
	const raw = (body ? body[1] : html).trim();
	return raw
		.replace(/<div\b[^>]*(?:class="[^"]*\bdesign-page\b[^"]*"|data-page-content=)[^>]*>[\s\S]*?<\/main>\s*<\/div>/i, '<main class="content"></main>')
		.replace(/<main\b[^>]*class="[^"]*\bcontent\b[^"]*"[^>]*>[\s\S]*?<\/main>/i, '<main class="content"></main>')
		.trim();
}

function toDesignViewport(viewport: ViewViewport, html: string, shell: boolean): UiWiringDesignViewport | undefined {
	const style = extractStyleText(html);
	const extractedHtml = shell ? extractShellHtml(html) : extractPageHtml(html);
	if (!extractedHtml) return undefined;
	const css = shell ? stripScopedPageCss(style) : extractScopedPageCss(style);
	return { viewport, html: extractedHtml, css };
}

function fallbackAlignmentManifest(root: string, target: string): string | undefined {
	const clean = target.replace(/[^A-Za-z0-9_-]/g, '');
	if (!clean) return undefined;
	const stem = clean.replace(/^Hub/, '').replace(/Page$/, '');
	for (const name of [...new Set([clean, stem])]) {
		const rel = join('output', 'alignment', 'manifests', `${name}.json`);
		if (existsSync(join(root, rel))) return rel;
	}
	return undefined;
}

export function resolveUiWiringDesign(
	root: string,
	input: Record<string, unknown>,
	target: string
): UiWiringDesignViewport[] {
	const direct = z.array(designViewportSchema).safeParse(input.design);
	if (direct.success && direct.data.length) return direct.data;
	let boards = resolveDesignArtboards(root, input, target).filter((b) => !b.state && !b.component);
	if (!boards.length) {
		const fallback = fallbackAlignmentManifest(root, target);
		if (fallback) {
			boards = resolveDesignArtboards(root, { manifestPath: fallback }, target).filter(
				(b) => !b.state && !b.component
			);
		}
	}
	if (!boards.length) return [];
	const shell = isShellTarget(target);
	const out: UiWiringDesignViewport[] = [];
	for (const viewport of VIEWPORTS) {
		const board = boards.find((b) => b.viewport === viewport);
		if (!board) continue;
		const entry = toDesignViewport(viewport, board.html, shell);
		if (entry) out.push(entry);
	}
	return out;
}
