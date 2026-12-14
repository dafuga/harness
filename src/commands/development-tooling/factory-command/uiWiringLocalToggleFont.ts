// @harness-uid u_kw7hf3onif
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'svelte/compiler';

export type TogglePlanLike = {
	bindings: ReadonlyArray<{
		kind: string;
		component: string;
		prop: string;
		factory: string;
		step?: string;
	}>;
	design?: ReadonlyArray<{ viewport: string; css: string }>;
};

const LOCAL_TOGGLE_RE = /^(?:toggle|expand|collapse)/i;
const ALLOWED_FONT_RE = /^(?:inherit|var\(--(?:hx-)?font-[a-z0-9-]+(?:\s*,[^)]+)?\))$/i;
const BARE_GENERIC_FONT_RE = /^font-family\s*:\s*(?:sans-serif|serif|cursive|fantasy)\s*$/i;
const ID_INPUT_RE = /^(?:id|[a-z]+Id)$/i;

function operationNeedsId(root: string, factory: string, stepId?: string): boolean {
	if (!root || !factory || factory === 'ui-local' || factory === 'route') return false;
	const p = join(root, 'designs/factories', factory, 'factory.json');
	if (!existsSync(p)) return false;
	try {
		const def = JSON.parse(readFileSync(p, 'utf8')) as {
			steps?: Array<{ id?: string; inputs?: unknown[] }>;
		};
		const steps = stepId ? (def.steps ?? []).filter((s) => s.id === stepId) : (def.steps ?? []);
		return steps.some((s) =>
			Array.isArray(s.inputs) && s.inputs.some((inp) => typeof inp === 'string' && ID_INPUT_RE.test(inp))
		);
	} catch {
		return false;
	}
}

function checkBareCardActions(
	root: string,
	plan: TogglePlanLike,
	fileMap: ReadonlyMap<string, string>,
	issues: string[]
): void {
	const pageEntries = [...fileMap.entries()].filter(([p]) => p.includes('/pages/'));
	for (const b of plan.bindings) {
		if (b.kind !== 'action' || b.factory === 'ui-local' || b.factory === 'route') continue;
		if (!/Card\.svelte$/i.test(b.component)) continue;
		const cardSrc = fileMap.get(b.component);
		if (!cardSrc || !operationNeedsId(root, b.factory, b.step)) continue;
		const cardPassesRecord = new RegExp(
			`onclick\\s*=\\s*\\{\\s*\\(\\)\\s*=>\\s*${b.prop}\\s*\\(\\s*[A-Za-z_$]`,
			'm'
		).test(cardSrc);
		if (cardPassesRecord) continue;
		const cardHasBare = new RegExp(`onclick\\s*=\\s*\\{\\s*${b.prop}\\s*\\}`, 'm').test(cardSrc);
		if (!cardHasBare) continue;
		const cardName = (b.component.split('/').pop() ?? b.component).replace(/\.svelte$/, '');
		const parentBindsRecord = pageEntries.some(([, src]) =>
			new RegExp(`<${cardName}\\b[^>]*\\b${b.prop}\\s*=\\s*\\{\\s*\\(\\)\\s*=>\\s*${b.prop}\\s*\\(`, 'm').test(src)
		);
		if (!parentBindsRecord) {
			issues.push(
				`${b.component} — Action "${b.prop}" (${b.factory}) requires an id input, but card uses bare onclick={${b.prop}} and parent does not bind a record; pass the record or id via onclick={() => ${b.prop}(record)} in ${cardName} or ${b.prop}={() => ${b.prop}(row)} in the page.`
			);
		}
	}
}

function checkStaticFilterButtons(path: string, content: string, issues: string[]): void {
	if (!path.includes('/pages/')) return;
	const staticPressed = [...content.matchAll(/\baria-pressed\s*=\s*["'](?:true|false)["']/gi)];
	if (staticPressed.length < 2) return;
	const hasDynamicPressed = /\baria-pressed\s*=\s*\{/.test(content);
	if (!hasDynamicPressed) {
		issues.push(
			`${path} — Filter buttons hardcode static aria-pressed="true"/"false"; bind aria-pressed dynamically to the active filter (prop or $state) and pass the chosen filter value on click.`
		);
	}
}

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
export function uiLocalToggleAndFontIssues(
	plan: TogglePlanLike,
	rawCode: unknown,
	root = process.cwd()
): string[] {
	if (typeof rawCode !== 'string') return [];
	let files: Array<{ path?: string; content?: string }> = [];
	try {
		const parsed = JSON.parse(rawCode) as { files?: Array<{ path?: string; content?: string }> };
		files = Array.isArray(parsed.files) ? parsed.files : [];
	} catch {
		return [];
	}
	const issues: string[] = [];
	const fileMap = new Map<string, string>();
	for (const file of files) {
		if (typeof file.path !== 'string' || typeof file.content !== 'string') continue;
		if (!file.path.endsWith('.svelte')) continue;
		fileMap.set(file.path, file.content);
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
		checkStaticFilterButtons(file.path, file.content, issues);
		try {
			const doc = parse(file.content, { modern: true });
			const css = doc.css?.content?.styles ?? '';
			if (css) cssFontFamilyIssues(file.path, css, issues);
		} catch {
			// Syntax errors are already reported by verifyUi
		}
	}
	checkBareCardActions(root, plan, fileMap, issues);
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
