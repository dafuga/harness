import { phase } from '../../../utils/development-tooling/buildTiming';
import postcss from 'postcss';
import { z } from 'zod';
import type { FactoryRunModelCaller } from '../factory-command/factoryRun.types';

const property =
	/^(?:(?:margin|padding)(?:-(?:inline|block|top|left|right|bottom)(?:-start|-end)?)?|(?:row-|column-)?gap|(?:min-|max-)?(?:height|width)|font-size|font-weight|line-height|letter-spacing|text-align|color|background(?:-color)?|border(?:-(?:top|right|bottom|left|color|width|radius))?|box-shadow|opacity|align-items|justify-(?:content|items)|grid-template-columns|flex(?:-(?:grow|shrink|basis))?)$/;
const forbiddenValue = /[;{}<>]|url\(|expression\(|@import|javascript:/i;
const safeValue = /^[a-z0-9#%,.+*/()\s_-]{1,120}$/i;
const edit = z.strictObject({
	file: z.string(),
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

export function editableStyles(file: string, source: string) {
	const { css } = styleSlice(file, source);
	const declarations: { file: string; selector: string; property: string; before: string }[] = [];
	postcss.parse(css).walkDecls(property, (d) => {
		if (d.parent?.type === 'rule' && safeValue.test(d.value) && !forbiddenValue.test(d.value))
			declarations.push({ file, selector: d.parent.selector, property: d.prop, before: d.value });
	});
	return declarations;
}

export function editableSelectors(file: string, source: string) {
	const { css } = styleSlice(file, source);
	const selectors = new Set<string>();
	postcss.parse(css).walkRules((rule) => {
		selectors.add(rule.selector);
	});
	return [...selectors].map((selector) => ({ file, selector }));
}

function applySingleEdit(root: postcss.Root, change: z.infer<typeof edit>) {
	if (change.before === '') {
		let matchedRule: postcss.Rule | undefined;
		let ruleCount = 0;
		root.walkRules((rule) => {
			if (rule.selector === change.selector) {
				matchedRule = rule;
				ruleCount++;
			}
		});
		if (ruleCount !== 1 || !matchedRule)
			throw Error('Unknown or ambiguous selector: ' + change.selector);
		matchedRule.append({ prop: change.property, value: change.after });
		return;
	}
	let count = 0;
	root.walkDecls(change.property, (d) => {
		if (
			d.parent?.type === 'rule' &&
			d.parent.selector === change.selector &&
			d.value === change.before
		) {
			d.value = change.after;
			count++;
		}
	});
	if (count !== 1)
		throw Error('Stale or ambiguous style: ' + change.selector + ' ' + change.property);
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

/** Models sometimes name a rule that is missing or repeated. Keep the edits that do apply. */
export function applyUsableStyles(files: Map<string, string>, edits: readonly unknown[]) {
	let current = new Map(files);
	const skipped: string[] = [];
	for (const change of edits) {
		try {
			current = new Map([...current, ...applyStyles(current, [change])]);
		} catch (error) {
			skipped.push(error instanceof Error ? error.message.slice(0, 200) : 'Unusable edit');
		}
	}
	const changes = [...current].filter(([file, text]) => files.get(file) !== text);
	return { changes, skipped };
}

function isEmberLaunchFailure(model: string, err: unknown): boolean {
	return (
		model === 'muse-ember-1.1' &&
		err instanceof Error &&
		'code' in err &&
		err.code === 'E_MODEL_EXEC'
	);
}

export async function proposeStyles(
	call: FactoryRunModelCaller,
	prompt: string,
	model = 'muse-ember-1.1',
	options?: { schema?: z.ZodType; systemPrompt?: string; images?: readonly string[] }
) {
	if (!['muse-ember-1.1', 'gemini-helium'].includes(model)) throw Error('Expected Ember or Helium');
	const request = {
		stepId: 'code-part',
		model,
		effort: 'high',
		maxBudgetUsd: 0,
		schema: options?.schema ?? schema,
		prompt,
		images: options?.images,
		systemPrompt:
			options?.systemPrompt ??
			'Improve the existing UI to match its approved prototype design. Inspect the attached diff/reference images, measured box deltas, and region summaries carefully. You may update listed CSS declarations (exact matching before value) or add a new safe visual declaration to an existing listed selector using before: "". Never use display/visibility/position, never hide elements, alter behavior, or approximate missing content. Favor existing design tokens. Return empty edits only if no safe improvement exists.'
	};
	try {
		return await phase('model', () => call(request), model, 1);
	} catch (e) {
		if (!isEmberLaunchFailure(model, e)) throw e;
		return phase('model', () => call({ ...request, model: 'gemini-helium' }), 'gemini-helium', 1);
	}
}
