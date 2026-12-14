import type { AST, parse } from 'svelte/compiler';
import { checkComponentStaticCss, parseCssRules } from './uiComponentCssChecks';
import { walk } from './uiWiringSourceAst';
import { isShellPath } from './uiWiringSourceScript';
import type { UiWiringPlan } from './uiWiringSource.types';

const HARDCODED_DATE_RE =
	/\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s+\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/;
const HARDCODED_COUNT_RE =
	/\b(?:One|Two|Three|Four|Five|Six|Seven|Eight|Nine|Ten)\s+(?:tasks?|agents?|projects?|plans?|reminders?|runs?|requests?|apps?)\b/i;
const PAGE_ROOT_SELECTOR_RE =
	/^(?:main(?:\.[\w-]+|\[data-part=[^\]]+\])?|\.ny|\.page|\.ny-wrap|\.page-wrap)$/i;
export const CALENDAR_WEEK_SCROLL_ATTR = 'data-calendar-scroll="week-body"';
const CALENDAR_SCROLL_OWNER_RE = /(?:ScheduledCalendar|HubScheduledPage)\.svelte$/i;
const LIST_SCROLLBOX_SELECTOR_RE = /(?:grid|list|cards|rows|items|\bul\b|\bol\b|\bsection\b)/i;
const ISO_PROP_NAME_RE = /^(?:created|updated|due|armed|synced|nextRun|lastRun)At$/;

export function checkStaticDataLiterals(fragment: AST.Fragment, issues: string[]) {
	walk(fragment, (n) => {
		if (n.type !== 'Text' || typeof n.data !== 'string') return;
		const dateMatch = HARDCODED_DATE_RE.exec(n.data);
		if (dateMatch) {
			issues.push(`Hardcoded date literal "${dateMatch[0]}" in static template text; bind dates from props or omit`);
		}
		const countMatch = HARDCODED_COUNT_RE.exec(n.data);
		if (countMatch) {
			issues.push(`Hardcoded count literal "${countMatch[0]}" in static template text; bind counts from props or omit`);
		}
	});
}

function designClasses(plan: UiWiringPlan): string[] {
	const html = plan.design?.[0]?.html ?? '';
	if (!html) return [];
	const out = new Set<string>();
	const re = /\bclass="([^"]+)"/g;
	for (let m = re.exec(html); m; m = re.exec(html)) {
		for (const cls of m[1].split(/\s+/)) {
			if (cls && !/^(?:content|design-page)$/.test(cls)) out.add(cls);
		}
	}
	return [...out];
}

export function checkDesignStyling(
	source: string,
	doc: ReturnType<typeof parse>,
	context: { path: string; plan: UiWiringPlan; companionCss?: string },
	issues: string[]
) {
	if (!context.plan.design?.length) return;
	const base = (context.path.split('/').pop() ?? context.path).replace(/\.svelte$/, '');
	const isPrimary = base === context.plan.target || context.path.includes('/pages/') || isShellPath(context.path);
	if (!isPrimary) return;
	const combinedCss = [doc.css?.content.styles ?? '', context.companionCss ?? ''].filter((s) => s.trim().length > 0).join('\n');
	if (!combinedCss.trim()) {
		issues.push('Unstyled component: missing <style> block from approved design; copy the approved design CSS into <style> with responsive @media queries');
	} else {
		const isShell = isShellPath(context.path);
		const isSharedComponent = !isShell && !context.path.includes('/pages/');
		checkComponentStaticCss(combinedCss, doc, { isComponentKind: context.plan.kind === 'component', isSharedComponent, isShell }, issues);
		if (!isShell && context.path.includes('/pages/')) checkPageRootStaticCss(combinedCss, source, issues, context.path);
	}
	const classes = designClasses(context.plan);
	if (classes.length && !classes.some((cls) => new RegExp(`\\b${cls.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(source))) {
		issues.push(`Unstyled component: template uses none of the approved design classes (${classes.slice(0, 6).join(', ')}); reproduce the approved design HTML structure and classes`);
	}
}

function parseCssPx(raw: string): number | null {
	const token = raw.trim().split(/\s+/)[0]?.toLowerCase() ?? '';
	if (!token || token === '0') return 0;
	const px = /^(-?[\d.]+)px$/.exec(token);
	if (px) return Number(px[1]);
	const rem = /^(-?[\d.]+)(?:rem|em)$/.exec(token);
	return rem ? Number(rem[1]) * 16 : null;
}

function checkRootCssRule(
	selector: string,
	decls: ReadonlyArray<{ prop: string; value: string }>,
	flags: { pad: boolean; margin: boolean; center: boolean },
	issues: string[]
) {
	if (!flags.pad) {
		const padDecl = decls.find((d) => (d.prop === 'padding' || d.prop === 'padding-top') && (parseCssPx(d.value) ?? 0) > 4);
		if (padDecl) {
			flags.pad = true;
			issues.push(`Page root CSS adds outer top padding (${Math.round(parseCssPx(padDecl.value) ?? 0)}px > 4px in "${selector}"); set padding: 0; margin: 0; on the page root and all @media blocks so the shell owns outer spacing`);
		}
	}
	if (!flags.margin) {
		for (const d of decls) {
			if (d.prop !== 'margin' && d.prop !== 'margin-top') continue;
			const first = d.value.trim().split(/\s+/)[0]?.toLowerCase() ?? '';
			const top = parseCssPx(first);
			if (first === 'auto' || (top !== null && top > 4)) {
				flags.margin = true;
				issues.push(`Page root CSS adds outer top margin (${first} in "${selector}"); set margin: 0; on the page root so the shell owns outer spacing`);
				break;
			}
		}
	}
	if (!flags.center && decls.some((d) => (d.prop === 'justify-content' || d.prop === 'align-content') && /^center$/i.test(d.value))) {
		flags.center = true;
		issues.push(`Page root CSS vertically centers content ("${selector}"); use justify-content: flex-start so the title starts at the top`);
	}
}

function ruleHasHeadingGap(decls: ReadonlyArray<{ prop: string; value: string }>): boolean {
	for (const d of decls) {
		if ((d.prop === 'gap' || d.prop === 'row-gap') && (parseCssPx(d.value) ?? 0) >= 16) return true;
		if (d.prop === 'margin' || d.prop === 'margin-top' || d.prop === 'margin-bottom') {
			const tokens = d.value.trim().split(/\s+/);
			const top = parseCssPx(tokens[0] ?? '');
			const bottom = tokens.length >= 3 ? parseCssPx(tokens[2] ?? '') : top;
			if ((top !== null && top >= 16) || (bottom !== null && bottom >= 16)) return true;
		}
	}
	return false;
}

function calendarWeekScrollClasses(source: string): { count: number; classes: Set<string> } {
	const matches = [...source.matchAll(/<[a-z][\w-]*\b[^>]*\bdata-calendar-scroll=["']week-body["'][^>]*>/gi)];
	const classes = new Set<string>();
	for (const m of matches) {
		const cls = /\bclass=["']([^"']+)["']/i.exec(m[0])?.[1] ?? '';
		for (const c of cls.split(/\s+/).filter(Boolean)) classes.add(c);
	}
	return { count: matches.length, classes };
}

function isExemptCalendarWeekScroll(selectors: string[], source: string, path?: string): boolean {
	const isCalendarOwner =
		(typeof path === 'string' && CALENDAR_SCROLL_OWNER_RE.test(path)) ||
		/\bdata-part=["']ScheduledCalendar["']/.test(source);
	if (!isCalendarOwner) return false;
	const { count, classes } = calendarWeekScrollClasses(source);
	if (count !== 1) return false;
	return selectors.every((sel) => {
		if (/\[data-calendar-scroll=["']?week-body["']?\]/i.test(sel)) return true;
		for (const c of classes) {
			if (new RegExp(`\\.${c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`).test(sel)) return true;
		}
		return false;
	});
}

/** Static code-part CSS check for page root flush spacing, <PageHeading> spacing, and list scroll-boxes. */
export function checkPageRootStaticCss(css: string, source: string, issues: string[], path?: string): void {
	const flags = { pad: false, margin: false, center: false };
	let hasHeadingGap = false;
	for (const rule of parseCssRules(css)) {
		const selectors = rule.selector.split(',').map((s) => s.trim()).filter(Boolean);
		if (selectors.some((s) => PAGE_ROOT_SELECTOR_RE.test(s))) {
			checkRootCssRule(selectors[0], rule.declarations, flags, issues);
		}
		if (!hasHeadingGap && ruleHasHeadingGap(rule.declarations)) hasHeadingGap = true;
		if (!rule.inAtRule && selectors.some((s) => LIST_SCROLLBOX_SELECTOR_RE.test(s))) {
			const hasMaxH = rule.declarations.some((d) => d.prop === 'max-height' && !/^none$/i.test(d.value));
			const hasScroll = rule.declarations.some((d) => (d.prop === 'overflow' || d.prop === 'overflow-y') && /\b(?:auto|scroll)\b/i.test(d.value));
			if (hasMaxH && hasScroll && !isExemptCalendarWeekScroll(selectors, source, path)) {
				issues.push(`Page list/grid "${selectors[0]}" sets max-height with overflow-y: auto/scroll (inner scroll box inside page); remove max-height and overflow-y so the page scrolls naturally`);
			}
		}
	}
	if (source.includes('<PageHeading') && !hasHeadingGap) {
		issues.push('Page composes <PageHeading> (which has margin: 0) with no >=16px vertical spacing below it; set display: flex; flex-direction: column; gap: 24px; on the page root (or margin-top: 24px on the first content block)');
	}
}

export function checkTemplateDateFormatting(
	fragment: AST.Fragment,
	formatHelpers: ReadonlySet<string>,
	safeCalls: Set<object>,
	issues: string[]
) {
	walk(fragment, (n) => {
		if (n.type === 'CallExpression') {
			const callee = n.callee as Record<string, unknown> | undefined;
			if (callee?.type === 'Identifier' && typeof callee.name === 'string' && formatHelpers.has(callee.name)) {
				safeCalls.add(n);
				return;
			}
			if (callee?.type === 'MemberExpression' && callee.computed !== true) {
				const prop = (callee.property as Record<string, unknown> | undefined)?.name;
				const args = Array.isArray(n.arguments) ? (n.arguments as Array<Record<string, unknown>>) : [];
				if (prop === 'toISOString') {
					issues.push('Do not call .toISOString() in templates; import { timeLabel } from "$reports/helpers/strings/formatTime" and call {timeLabel(value)}');
				}
				if ((prop === 'slice' || prop === 'substring') && args.length >= 2 && args[0]?.type === 'Literal' && args[0].value === 0 && args[1]?.type === 'Literal' && args[1].value === 10) {
					issues.push('Do not format dates with .slice(0, 10); import { timeLabel } from "$reports/helpers/strings/formatTime" and call {timeLabel(value)}');
				}
			}
		}
		if (n.type === 'ExpressionTag') {
			const expr = n.expression as Record<string, unknown> | undefined;
			if (expr?.type === 'Identifier' && typeof expr.name === 'string' && ISO_PROP_NAME_RE.test(expr.name)) {
				issues.push(`Raw ISO date field {${expr.name}} rendered without formatting; import { timeLabel } from "$reports/helpers/strings/formatTime" and render {timeLabel(${expr.name})}`);
			}
			if (expr?.type === 'MemberExpression' && expr.computed !== true) {
				const prop = (expr.property as Record<string, unknown> | undefined)?.name;
				if (typeof prop === 'string' && ISO_PROP_NAME_RE.test(prop)) {
					issues.push(`Raw ISO date field {*.${prop}} rendered without formatting; import { timeLabel } from "$reports/helpers/strings/formatTime" and render {timeLabel(...)}`);
				}
			}
		}
	});
}
