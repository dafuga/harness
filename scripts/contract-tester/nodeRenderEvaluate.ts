import { hasClass, nodeText, queryAll, queryOne, UnsupportedSelectorError } from './htmlQuery';
import type { HtmlNode } from './htmlQuery.types';
import type { SsrCheckResult } from './nodeRenderCheck.types';
import type { NodeSsrCheck } from './shadowTypes';

function evaluateCount(
	root: HtmlNode,
	check: Extract<NodeSsrCheck, { kind: 'count' }>
): SsrCheckResult {
	const actual = queryAll(root, check.selector).length;
	return actual === check.equals
		? { status: 'pass', observed: actual }
		: {
				status: 'fail',
				error: `${check.selector} count was ${actual}, expected ${check.equals}.`
			};
}

function evaluateText(
	el: HtmlNode,
	check: Extract<NodeSsrCheck, { kind: 'text' }>
): SsrCheckResult {
	if (check.equals === undefined) {
		return { status: 'invalid', error: 'SSR text check requires exact equals.' };
	}
	const actual = nodeText(el).trim();
	if (actual !== check.equals) {
		return {
			status: 'fail',
			error: `text was ${JSON.stringify(actual)}, expected ${JSON.stringify(check.equals)}.`
		};
	}
	return { status: 'pass', observed: actual };
}

function evaluateAttr(
	el: HtmlNode,
	check: Extract<NodeSsrCheck, { kind: 'attr' }>
): SsrCheckResult {
	const actual = check.name in el.attrs ? el.attrs[check.name] : null;
	return actual === check.equals
		? { status: 'pass', observed: actual }
		: {
				status: 'fail',
				error: `attr ${check.name} was ${JSON.stringify(actual)}, expected ${JSON.stringify(check.equals)}.`
			};
}

function evaluateHasAttr(
	el: HtmlNode,
	check: Extract<NodeSsrCheck, { kind: 'hasAttr' }>
): SsrCheckResult {
	const actual = check.name in el.attrs;
	return actual === check.equals
		? { status: 'pass', observed: actual }
		: {
				status: 'fail',
				error: `hasAttr(${check.name}) was ${actual}, expected ${check.equals}.`
			};
}

function evaluateHasClass(
	el: HtmlNode,
	check: Exclude<NodeSsrCheck, { kind: 'count' | 'text' | 'attr' | 'hasAttr' }>
): SsrCheckResult {
	const actual = hasClass(el, check.name);
	return actual === check.equals
		? { status: 'pass', observed: actual }
		: { status: 'fail', error: `hasClass(${check.name}) was ${actual}, expected ${check.equals}.` };
}

function evaluateSsrCheck(root: HtmlNode, check: NodeSsrCheck): SsrCheckResult {
	if (check.kind === 'count') return evaluateCount(root, check);
	const el = queryOne(root, check.selector);
	if (!el)
		return { status: 'fail', error: `Missing element matching ${check.selector} in SSR output.` };
	if (check.kind === 'text') return evaluateText(el, check);
	if (check.kind === 'attr') return evaluateAttr(el, check);
	if (check.kind === 'hasAttr') return evaluateHasAttr(el, check);
	return evaluateHasClass(el, check);
}

/** One structured check against the rendered HTML; an unsupported selector is invalid. */
export function evaluateChecked(root: HtmlNode, check: NodeSsrCheck): SsrCheckResult {
	try {
		return evaluateSsrCheck(root, check);
	} catch (err) {
		if (err instanceof UnsupportedSelectorError) return { status: 'invalid', error: err.message };
		throw err;
	}
}
