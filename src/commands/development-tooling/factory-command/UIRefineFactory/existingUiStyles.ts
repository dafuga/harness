import postcss from 'postcss';
import { z } from 'zod';

const property =
	/^(?:(?:margin|padding)(?:-(?:inline|block|top|left|right|bottom)(?:-start|-end)?)?|(?:row-|column-)?gap|(?:min-|max-)?(?:height|width)|font-size|font-weight|line-height|letter-spacing|text-align|color|background(?:-color)?|border(?:-(?:top|right|bottom|left|color|width|radius))?|box-shadow|opacity|align-items|justify-(?:content|items)|grid-template-columns|flex(?:-(?:grow|shrink|basis))?)$/;
const forbiddenValue = /[;{}<>]|url\(|expression\(|@import|javascript:/i;
const safeValue = /^[a-z0-9#%,.+*/()\s_-]{1,120}$/i;
const edit = z.strictObject({
	file: z.string(),
	condition: z.string(),
	selector: z.string(),
	property: z.string().regex(property),
	before: z.string(),
	after: z
		.string()
		.trim()
		.min(1)
		.refine((v) => safeValue.test(v) && !forbiddenValue.test(v), 'Unsafe CSS value')
});
const schema = z.strictObject({ edits: z.array(edit).max(48) });

function styleSlice(file: string, source: string) {
	if (!file.endsWith('.svelte')) return { prefix: '', css: source, suffix: '' };
	const matches = [...source.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)];
	if (matches.length !== 1) throw Error('Expected one <style> block in ' + file);
	const m = matches[0];
	const idx = m.index ?? 0;
	const openEnd = idx + m[0].indexOf('>') + 1;
	const closeStart = idx + m[0].lastIndexOf('</style>');
	return { prefix: source.slice(0, openEnd), css: m[1], suffix: source.slice(closeStart) };
}

/** The screen sizes and other conditions a rule sits in, outermost first; '' always applies. */
function conditionOf(rule: postcss.Rule) {
	const around: string[] = [];
	for (let node = rule.parent; node && node.type !== 'root'; node = node.parent) {
		// Animation steps and rules inside rules are not addressable by selector alone.
		if (!(node instanceof postcss.AtRule) || /keyframes$/i.test(node.name)) return null;
		around.unshift(`@${node.name} ${node.params}`.replace(/\s+/g, ' ').trim());
	}
	return around.join(' / ');
}

function styleRules(root: postcss.Root) {
	const rules: { rule: postcss.Rule; condition: string }[] = [];
	root.walkRules((rule) => {
		const condition = conditionOf(rule);
		if (condition !== null) rules.push({ rule, condition });
	});
	return rules;
}

const ownDeclarations = (rule: postcss.Rule) =>
	rule.nodes.filter((node): node is postcss.Declaration => node.type === 'decl');

export function editableStyles(file: string, source: string) {
	return styleRules(postcss.parse(styleSlice(file, source).css)).flatMap(({ rule, condition }) =>
		ownDeclarations(rule)
			.filter((d) => property.test(d.prop) && safeValue.test(d.value))
			.filter((d) => !forbiddenValue.test(d.value))
			.map((d) => ({
				file,
				condition,
				selector: rule.selector,
				property: d.prop,
				before: d.value
			}))
	);
}

/** One screen size each, for a rule that so far looks the same on all of them. */
export const screenConditions = {
	phone: '@media (max-width: 760px)',
	tablet: '@media (min-width: 761px) and (max-width: 1000px)'
};
const perScreen = new Set(Object.values(screenConditions));

/** The same rules for phone and tablet alone; an edit that uses one writes the block. */
export function screenSelectors(listed: readonly ReturnType<typeof editableSelectors>[number][]) {
	const has = (selector: string, condition: string) =>
		listed.filter((row) => row.selector === selector && row.condition === condition).length;
	return listed.flatMap((row) =>
		row.condition || has(row.selector, '') !== 1
			? []
			: [...perScreen]
					.filter((condition) => !has(row.selector, condition))
					.map((condition) => ({ ...row, condition }))
	);
}

/** Every addressable rule. One that is written twice is listed twice, so nobody edits half of it. */
export function editableSelectors(file: string, source: string) {
	return styleRules(postcss.parse(styleSlice(file, source).css)).map(({ rule, condition }) => ({
		file,
		condition,
		selector: rule.selector
	}));
}

function applySingleEdit(root: postcss.Root, change: z.infer<typeof edit>) {
	const where = change.condition ? `${change.selector} in ${change.condition}` : change.selector;
	const find = (wanted: string) =>
		styleRules(root).filter(
			({ rule, condition }) => rule.selector === change.selector && condition === wanted
		);
	const matches = find(change.condition);
	if (!matches.length && perScreen.has(change.condition) && find('').length === 1) {
		if (change.before) throw Error('Stale or ambiguous style: ' + where + ' ' + change.property);
		const rule = postcss.rule({ selector: change.selector });
		rule.append({ prop: change.property, value: change.after });
		const params = change.condition.slice('@media '.length);
		root.append(postcss.atRule({ name: 'media', params, nodes: [rule] }));
		return;
	}
	if (matches.length !== 1) throw Error('Unknown or ambiguous selector: ' + where);
	const { rule } = matches[0];
	const present = ownDeclarations(rule).filter((d) => d.prop === change.property);
	const stale = Error('Stale or ambiguous style: ' + where + ' ' + change.property);
	if (change.before === '') {
		if (present.length) throw stale;
		rule.append({ prop: change.property, value: change.after });
		return;
	}
	const same = present.filter((d) => d.value === change.before);
	if (same.length !== 1) throw stale;
	same[0].value = change.after;
}

export function applyStyles(files: Map<string, string>, edits: unknown) {
	const result = new Map<string, string>();
	for (const change of schema.parse({ edits }).edits) {
		const source = result.get(change.file) ?? files.get(change.file);
		if (!source) throw Error('Stylesheet outside pinned targets');
		const slice = styleSlice(change.file, source);
		const root = postcss.parse(slice.css);
		applySingleEdit(root, change);
		result.set(change.file, slice.prefix + root.toString() + slice.suffix);
	}
	return result;
}
