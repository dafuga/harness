// @harness-uid u_kw7hf3onif
import { parse } from 'svelte/compiler';

export type TogglePlanLike = {
	bindings: ReadonlyArray<{
		kind: string;
		component: string;
		prop: string;
		factory: string;
	}>;
	design?: ReadonlyArray<{ viewport: string; css: string }>;
};

const LOCAL_TOGGLE_RE = /^(?:toggle|expand|collapse)/i;
const ALLOWED_FONT_RE = /^(?:inherit|var\(--(?:hx-)?font-[a-z0-9-]+(?:\s*,[^)]+)?\))$/i;
const BARE_GENERIC_FONT_RE = /^font-family\s*:\s*(?:sans-serif|serif|cursive|fantasy)\s*$/i;

function cssFontFamilyIssues(path: string, css: string, issues: string[]): void {
	const re = /font-family\s*:\s*([^;{}]+)/gi;
	for (let m = re.exec(css); m; m = re.exec(css)) {
		const rawVal = m[1].trim();
		if (!rawVal || ALLOWED_FONT_RE.test(rawVal)) continue;
		issues.push(
			`${path} — CSS sets own/generic font-family ("${rawVal}"); never set a custom or generic font-family in pages/components — use font-family: inherit or an app font token (var(--hx-font-sans) / var(--hx-font-mono) for ids and commits).`
		);
	}
}

function checkLocalToggleFile(
	path: string,
	content: string,
	toggleProps: readonly string[],
	issues: string[]
): void {
	for (const prop of toggleProps) {
		const hasState = /\$state\s*(?:<[^>]+>)?\s*\(/.test(content);
		const hasAriaExpanded = /\baria-expanded\s*=/.test(content);
		const hasAriaControls = /\baria-controls\s*=/.test(content);
		const subject = prop.replace(LOCAL_TOGGLE_RE, '').toLowerCase();
		const rendersSubject =
			!subject ||
			new RegExp(`\\b${subject}\\b`, 'i').test(
				content.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
			);
		const missing: string[] = [];
		if (!hasState) missing.push('$state');
		if (!hasAriaExpanded) missing.push('aria-expanded');
		if (!hasAriaControls) missing.push('aria-controls');
		if (!rendersSubject) missing.push(`rendered ${subject} content`);
		if (missing.length) {
			issues.push(
				`${path} — Local ui-local toggle "${prop}" must be owned by this component (${missing.join(', ')} missing); declare $state(false), wire aria-expanded and aria-controls on the button, and render the toggled content (plus a short empty sentence when none).`
			);
		}
	}
}

/**
 * Code-part check for:
 * (1) Planned `ui-local` toggle actions (e.g. `toggleSteps` on `PlanCard`): must be owned locally
 *     with `$state`, `aria-expanded`, `aria-controls`, and rendered toggled content.
 * (2) CSS `font-family`: pages and components may only use `inherit` or an app font token
 *     (`var(--hx-font-...)` / `var(--hx-font-mono)` for ids and commits).
 */
export function uiLocalToggleAndFontIssues(plan: TogglePlanLike, rawCode: unknown): string[] {
	if (typeof rawCode !== 'string') return [];
	let files: Array<{ path?: string; content?: string }> = [];
	try {
		const parsed = JSON.parse(rawCode) as { files?: Array<{ path?: string; content?: string }> };
		files = Array.isArray(parsed.files) ? parsed.files : [];
	} catch {
		return [];
	}
	const issues: string[] = [];
	for (const file of files) {
		if (typeof file.path !== 'string' || typeof file.content !== 'string') continue;
		if (!file.path.endsWith('.svelte')) continue;
		const toggleProps = plan.bindings
			.filter(
				(b) =>
					b.kind === 'action' &&
					b.factory === 'ui-local' &&
					b.component === file.path &&
					LOCAL_TOGGLE_RE.test(b.prop)
			)
			.map((b) => b.prop);
		if (toggleProps.length) {
			checkLocalToggleFile(file.path, file.content, toggleProps, issues);
		}
		try {
			const doc = parse(file.content, { modern: true });
			const css = doc.css?.content?.styles ?? '';
			if (css) cssFontFamilyIssues(file.path, css, issues);
		} catch {
			// Syntax errors are already reported by verifyUi
		}
	}
	return issues;
}

/** Plan-level font check: reject bare generic font-family (e.g. sans-serif) in design CSS. */
export function planLocalToggleAndFontIssues(plan: TogglePlanLike): string[] {
	const issues: string[] = [];
	for (const vp of plan.design ?? []) {
		const re = /font-family\s*:\s*([^;{}]+)/gi;
		for (let m = re.exec(vp.css ?? ''); m; m = re.exec(vp.css ?? '')) {
			if (BARE_GENERIC_FONT_RE.test(`font-family:${m[1].trim()}`)) {
				issues.push(
					`Design (${vp.viewport}) sets bare generic font-family "${m[1].trim()}"; use inherit or app font token (var(--hx-font-sans) / var(--hx-font-mono)).`
				);
			}
		}
	}
	return [...new Set(issues)];
}
