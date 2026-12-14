import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const LIGHT_THEME_REL = 'packages/reports/src/lib/styles/app-theme-light.css';
const BASE_TOKENS_REL = 'packages/reports/src/lib/styles/app-tokens.css';

function normalizeHex(raw: string): string | null {
	const v = raw.trim().toLowerCase();
	if (/^#[0-9a-f]{6}$/.test(v)) return v;
	if (/^#[0-9a-f]{3}$/.test(v)) return `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`;
	return null;
}

function loadLightColorTokens(root: string): Map<string, string> {
	const tokens = new Map<string, string>();
	for (const rel of [BASE_TOKENS_REL, LIGHT_THEME_REL]) {
		const full = join(root, rel);
		if (!existsSync(full)) continue;
		const css = readFileSync(full, 'utf8');
		for (const m of css.matchAll(/(--hx-color-[\w-]+)\s*:\s*([^;]+);/g)) {
			const hex = normalizeHex(m[2]);
			if (hex) tokens.set(m[1], hex);
		}
	}
	return tokens;
}

function extractStyleBlocks(svelteSource: string): string {
	return [...svelteSource.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)]
		.map((m) => m[1])
		.join('\n');
}

function checkRuleColorPairs(path: string, css: string, issues: string[]): void {
	const blocks = css.matchAll(/[^{}]*\{([^{}]*)\}/g);
	for (const block of blocks) {
		const body = block[1];
		const bgMatch = /(?:^|;|\s)background(?:-color)?\s*:\s*([^;]+)/i.exec(body);
		const colorMatch = /(?:^|;|\s)color\s*:\s*([^;]+)/i.exec(body);
		if (!bgMatch || !colorMatch) continue;
		const bg = bgMatch[1].trim();
		const fg = colorMatch[1].trim();

		// --hx-color-primary fill (dark brown #755200 in light theme) must pair with --hx-color-primary-contrast / white
		if (/var\(\s*--hx-color-primary(?:\s*,|\s*\))/.test(bg)) {
			const isWhiteContrast =
				/--hx-color-primary-contrast\b/i.test(fg) || /^#(?:fff|ffffff)$|^white$/i.test(fg);
			if (!isWhiteContrast) {
				issues.push(
					`${path}: background uses --hx-color-primary (#755200 in light theme) with non-contrast color "${fg}"; for Option B gold action buttons use background: var(--hx-color-primary-gold); color: var(--hx-color-primary-gold-ink); border-color: var(--hx-color-primary-gold-line)`
				);
			}
		}

		// --hx-color-primary-gold(-hover) fill (#f3c33b) must pair with --hx-color-primary-gold-ink (dark text), never white
		if (/var\(\s*--hx-color-primary-gold(?:-hover)?(?:\s*,|\s*\))/.test(bg)) {
			const isLightText =
				/--hx-color-primary-contrast\b/i.test(fg) || /^#(?:fff|ffffff)$|^white$/i.test(fg);
			if (isLightText) {
				issues.push(
					`${path}: background uses --hx-color-primary-gold (#f3c33b) with light text "${fg}"; use color: var(--hx-color-primary-gold-ink) for dark contrasting text on gold buttons`
				);
			}
		}
	}
}

/**
 * Non-browser code-part check for shared color tokens:
 * 1. Rejects literal hex fallbacks inside var(--hx-color-*, #hex) that differ from the token's light-theme value.
 * 2. Rejects --hx-color-primary backgrounds paired with non-contrast text (use --hx-color-primary-gold + -gold-ink).
 * 3. Rejects --hx-color-primary-gold backgrounds paired with white/contrast text.
 */
export function uiColorTokenIssues(root: string, source: unknown): string[] {
	if (typeof source !== 'string') return [];
	let files: Array<{ path: string; content: string }>;
	try {
		const parsed = JSON.parse(source) as { files?: Array<{ path?: unknown; content?: unknown }> };
		if (!Array.isArray(parsed?.files)) return [];
		files = parsed.files.filter(
			(f): f is { path: string; content: string } =>
				typeof f?.path === 'string' && typeof f?.content === 'string'
		);
	} catch {
		return [];
	}

	const lightTokens = loadLightColorTokens(root);
	if (lightTokens.size === 0) return [];
	const issues: string[] = [];

	for (const { path, content } of files) {
		const css = extractStyleBlocks(content);
		if (!css) continue;
		const seenFallbacks = new Set<string>();
		for (const m of css.matchAll(/var\(\s*(--hx-color-[\w-]+)\s*,\s*([^)]+)\)/g)) {
			const token = m[1];
			const fbRaw = m[2].trim();
			const fbHex = normalizeHex(fbRaw);
			const realHex = lightTokens.get(token);
			if (fbHex && realHex && fbHex !== realHex) {
				const key = `${token}:${fbHex}`;
				if (seenFallbacks.has(key)) continue;
				seenFallbacks.add(key);
				const hint =
					token === '--hx-color-primary' && fbHex === '#f3c33b'
						? '; use var(--hx-color-primary-gold) with var(--hx-color-primary-gold-ink) for gold buttons'
						: '; omit the fallback or match the token value';
				issues.push(
					`${path}: var(${token}, ${fbRaw}) fallback differs from light-theme value ${realHex}${hint}`
				);
			}
		}
		checkRuleColorPairs(path, css, issues);
	}
	return issues;
}
