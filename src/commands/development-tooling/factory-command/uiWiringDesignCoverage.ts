// @harness-uid u_kw7hf3onif
import type { UiWiringDesignViewport } from './uiWiringDesign';

export type CoverageBinding = {
	kind: 'action' | 'field' | 'route';
	selector: string;
	label: string;
	component: string;
	prop: string;
};

type ParsedElement = {
	tag: 'a' | 'button' | 'section';
	attrs: string;
	id: string;
	classes: string[];
	href: string;
	ariaLabelledBy: string;
	label: string;
	index: number;
	start: number;
	end: number;
};

const STATIC_ATTR_RE = /\bdata-(?:static|harness-static)\b|\bdata-wiring\s*=\s*["']static["']/i;
const SHELL_CHROME_CLASS_RE = /\b(?:hh-topbar|hs-sidebar|hh-brand|hh-account-trigger|hs-nav-item)\b/i;

function attrValue(attrs: string, name: string): string {
	const m = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(attrs);
	return (m?.[1] ?? m?.[2] ?? m?.[3] ?? '').trim();
}

function stripTags(html: string): string {
	return html
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
}

function normWord(text: string): string {
	return text
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, ' ')
		.trim();
}

function extractElements(html: string, tag: 'a' | 'button' | 'section'): ParsedElement[] {
	const cleaned = html
		.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
		.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
	const re = new RegExp(`<${tag}\\b([^>]*)>([\\s\\S]*?)<\\/${tag}>`, 'gi');
	const out: ParsedElement[] = [];
	let index = 0;
	for (let m = re.exec(cleaned); m; m = re.exec(cleaned)) {
		const attrs = m[1] ?? '';
		const inner = m[2] ?? '';
		if (STATIC_ATTR_RE.test(attrs) || SHELL_CHROME_CLASS_RE.test(attrs)) continue;
		const id = attrValue(attrs, 'id');
		const classes = attrValue(attrs, 'class').split(/\s+/).filter(Boolean);
		const href = attrValue(attrs, 'href');
		const ariaLabelledBy = attrValue(attrs, 'aria-labelledby');
		const headingMatch = tag === 'section' ? /<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/i.exec(inner) : null;
		const label =
			(headingMatch ? stripTags(headingMatch[1]) : '') ||
			attrValue(attrs, 'aria-label') ||
			stripTags(inner).slice(0, 60) ||
			id;
		index += 1;
		out.push({
			tag,
			attrs,
			id,
			classes,
			href,
			ariaLabelledBy,
			label,
			index,
			start: m.index,
			end: m.index + m[0].length
		});
	}
	return out;
}

function selectorMatchesClass(selector: string, cls: string): boolean {
	if (!cls || cls === 'active') return false;
	const escaped = cls.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	return new RegExp(`\\.${escaped}(?=$|[\\s.:#[\\],>~+])`).test(selector);
}

function isInteractiveCovered(
	el: ParsedElement,
	sections: readonly ParsedElement[],
	bindings: readonly CoverageBinding[]
): boolean {
	const elLabel = normWord(el.label);
	const isActiveOnly = el.classes.includes('active');
	const parentSection = sections.find((s) => el.start >= s.start && el.end <= s.end);
	for (const b of bindings) {
		if (b.kind !== 'route' && b.kind !== 'action') continue;
		const sel = b.selector.trim();
		if (el.id && new RegExp(`#${el.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[\\s.:#[\\],>~+])`).test(sel)) {
			return true;
		}
		if (el.href && el.href !== '#' && sel.includes(el.href)) return true;
		if (el.classes.some((c) => selectorMatchesClass(sel, c))) return true;
		if (isActiveOnly && /\.active(?=$|[\s.:#[\],>~+])/.test(sel)) return true;
		if (
			parentSection &&
			new RegExp(`\\b${el.tag}$`).test(sel) &&
			((parentSection.id && sel.includes(`#${parentSection.id}`)) ||
				(parentSection.ariaLabelledBy && sel.includes(parentSection.ariaLabelledBy)))
		) {
			return true;
		}
		const bLabel = normWord(b.label);
		const bProp = normWord(b.prop.replace(/([a-z])([A-Z])/g, '$1 $2'));
		if (elLabel && (bLabel === elLabel || bProp === elLabel)) return true;
	}
	return false;
}

function isSectionCovered(
	el: ParsedElement,
	totalSections: number,
	bindings: readonly CoverageBinding[]
): boolean {
	const dataFields = bindings.filter(
		(b) => b.kind === 'field' && !/PageHeading\.svelte$/i.test(b.component)
	);
	if (totalSections === 1) return dataFields.length > 0;
	const elLabel = normWord(el.label);
	for (const b of dataFields) {
		const sel = b.selector.trim();
		if (el.id && new RegExp(`#${el.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[\\s.:#[\\],>~+])`).test(sel)) {
			return true;
		}
		if (el.ariaLabelledBy && sel.includes(el.ariaLabelledBy)) return true;
		if (el.classes.some((c) => c !== 'card' && c !== 'full' && selectorMatchesClass(sel, c))) {
			return true;
		}
		if (new RegExp(`section:nth-of-type\\(${el.index}\\)`, 'i').test(sel)) return true;
		const bLabel = normWord(b.label);
		const bProp = normWord(b.prop.replace(/([a-z])([A-Z])/g, '$1 $2'));
		if (elLabel && (bLabel === elLabel || bProp === elLabel || bLabel.includes(elLabel))) {
			return true;
		}
	}
	return false;
}

/**
 * Refuse page plans where visible design links, tabs, buttons, or sections are neither
 * bound in `bindings` nor explicitly marked static (`data-static` / `data-wiring="static"`).
 */
export function designCoverageIssues(
	_target: string,
	kind: 'page' | 'component',
	design: readonly UiWiringDesignViewport[],
	bindings: readonly CoverageBinding[]
): string[] {
	if (kind === 'component' || !design.length) return [];
	const vp = design.find((d) => d.viewport === 'desktop') ?? design[0];
	if (!vp?.html) return [];
	const issues: string[] = [];
	const seen = new Set<string>();
	const pushUnique = (msg: string) => {
		if (!seen.has(msg)) {
			seen.add(msg);
			issues.push(msg);
		}
	};

	const sections = extractElements(vp.html, 'section');
	for (const tag of ['a', 'button'] as const) {
		for (const el of extractElements(vp.html, tag)) {
			if (!isInteractiveCovered(el, sections, bindings)) {
				const desc = el.label || el.id || el.href || tag;
				pushUnique(
					`Unbound design <${tag}> "${desc}" (add a route/action binding or mark data-static)`
				);
			}
		}
	}

	for (const sec of sections) {
		if (!isSectionCovered(sec, sections.length, bindings)) {
			const desc = sec.label || sec.id || `section #${sec.index}`;
			pushUnique(
				`Unbound design <section> "${desc}" (add a field binding or mark data-static)`
			);
		}
	}
	return issues;
}
