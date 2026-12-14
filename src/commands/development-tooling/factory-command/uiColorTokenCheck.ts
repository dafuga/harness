import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { styleFiles } from './factoryUiStylesheet';

const LIGHT_THEME_REL = 'packages/reports/src/lib/styles/app-theme-light.css';
const BASE_TOKENS_REL = 'packages/reports/src/lib/styles/app-tokens.css';
const allTokensCache = new Map<string, Set<string>>();

/** Load all valid --hx-* custom properties defined in the shared Hub stylesheets. */
export function loadAllHubTokens(root: string): Set<string> {
	const cached = allTokensCache.get(root);
	if (cached) return cached;
	const tokens = new Set<string>();
	for (const rel of styleFiles(true, false).filter((f) => f.endsWith('.css'))) {
		const full = join(root, rel);
		if (!existsSync(full)) continue;
		const css = readFileSync(full, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
		for (const m of css.matchAll(/(--hx-[a-z0-9-]+)\s*:/gi)) {
			tokens.add(m[1]);
		}
	}
	allTokensCache.set(root, tokens);
	return tokens;
}

function editDistance(a: string, b: string): number {
	const dp = Array.from({ length: b.length + 1 }, (_, j) => j);
	for (let i = 1; i <= a.length; i++) {
		let prev = dp[0];
		dp[0] = i;
		for (let j = 1; j <= b.length; j++) {
			const tmp = dp[j];
			dp[j] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j], dp[j - 1]);
			prev = tmp;
		}
	}
	return dp[b.length];
}

export function closestValidToken(unknown: string, valid: ReadonlySet<string>): string {
	const normalized = unknown.replace(/--hx-font-mono\b/i, '--hx-font-family-code').replace(/--hx-font-sans\b/i, '--hx-font-family-sans');
	if (valid.has(normalized)) return normalized;
	const parts = new Set(normalized.split('-').filter(Boolean));
	let best = '--hx-color-text';
	let bestScore = Infinity;
	for (const cand of valid) {
		const cParts = cand.split('-').filter(Boolean);
		const overlap = cParts.filter((p) => parts.has(p)).length;
		const score = editDistance(normalized, cand) - overlap * 4;
		if (score < bestScore) {
			bestScore = score;
			best = cand;
		}
	}
	return best;
}

/** Short list of valid font, color, spacing, and radius tokens extracted directly from the shared Hub token source. */
export function validHubTokensPromptLines(root = process.cwd()): string {
	const all = [...loadAllHubTokens(root)].sort();
	if (!all.length) return '';
	const fonts = all.filter((t) => t.startsWith('--hx-font-family-'));
	const colors = all.filter((t) => /^--hx-color-(?:background|surface|text|border|primary|accent|error|warning|success|chip-grey|hover|shadow)/.test(t));
	const spaces = all.filter((t) => /^--hx-space-(?:4|6|8|10|12|14|16|18|20|24|28|32)$/.test(t));
	const radii = all.filter((t) => t.startsWith('--hx-radius'));
	return [
		'Valid shared Hub CSS tokens (extracted from the repo token source — NEVER invent --hx-* names like --hx-font-sans or --hx-font-mono):',
		`- Fonts: ${fonts.join(', ')}`,
		`- Colors: ${colors.join(', ')}`,
		`- Spacing: ${spaces.join(', ')}`,
		`- Radius: ${radii.join(', ')}`
	].join('\n');
}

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
export function uiColorTokenIssues(
	root: string,
	source: unknown,
	lockedPaths?: ReadonlySet<string>
): string[] {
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
	const allTokens = loadAllHubTokens(root);
	if (lightTokens.size === 0 && allTokens.size === 0) return [];
	const issues: string[] = [];

	for (const { path, content } of files) {
		if (lockedPaths?.has(path)) continue;
		const css = extractStyleBlocks(content).replace(/\/\*[\s\S]*?\*\//g, '');
		if (!css) continue;
		if (allTokens.size > 0) {
			const seenUnknown = new Set<string>();
			for (const m of css.matchAll(/var\(\s*(--hx-[a-z0-9-]+)\b/gi)) {
				const token = m[1];
				if (allTokens.has(token) || seenUnknown.has(token)) continue;
				seenUnknown.add(token);
				const suggestion = closestValidToken(token, allTokens);
				issues.push(
					`${path}: unknown token var(${token}) is not defined in the shared Hub token source; use var(${suggestion}) instead`
				);
			}
		}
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

export type TokenNormalizationRecord = {
	path: string;
	from: string;
	to: string;
};

/** Replace unknown --hx-* tokens in <style> blocks with closestValidToken before validation. */
export function normalizeUnknownHubTokens(
	root: string,
	source: unknown,
	lockedPaths?: ReadonlySet<string>
): { normalizedJson: string; normalizations: TokenNormalizationRecord[] } {
	if (typeof source !== 'string') return { normalizedJson: String(source ?? ''), normalizations: [] };
	let parsed: { files?: Array<{ path?: unknown; content?: unknown }> };
	try {
		parsed = JSON.parse(source) as { files?: Array<{ path?: unknown; content?: unknown }> };
		if (!Array.isArray(parsed?.files)) return { normalizedJson: source, normalizations: [] };
	} catch {
		return { normalizedJson: source, normalizations: [] };
	}
	const allTokens = loadAllHubTokens(root);
	if (allTokens.size === 0) return { normalizedJson: source, normalizations: [] };
	const normalizations: TokenNormalizationRecord[] = [];
	const seen = new Set<string>();
	let changed = false;
	const nextFiles = parsed.files.map((entry) => {
		if (typeof entry?.path !== 'string' || typeof entry?.content !== 'string') return entry;
		const filePath = entry.path;
		if (lockedPaths?.has(filePath)) return entry;
		const nextContent = entry.content.replace(/<style\b([^>]*)>([\s\S]*?)<\/style>/gi, (full, attrs, css: string) => {
			const updated = css.replace(/var\(\s*(--hx-[a-z0-9-]+)\b/gi, (m, token: string) => {
				if (allTokens.has(token)) return m;
				const to = closestValidToken(token, allTokens);
				if (to === token) return m;
				changed = true;
				const key = `${filePath}|${token}|${to}`;
				if (!seen.has(key)) {
					seen.add(key);
					normalizations.push({ path: filePath, from: token, to });
				}
				return m.replace(token, to);
			});
			return updated === css ? full : `<style${attrs}>${updated}</style>`;
		});
		return nextContent === entry.content ? entry : { ...entry, content: nextContent };
	});
	return {
		normalizedJson: changed ? JSON.stringify({ ...parsed, files: nextFiles }) : source,
		normalizations
	};
}
