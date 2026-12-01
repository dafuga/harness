import type { Page } from 'playwright';
import { eq, locateTarget } from './browserRowLocate';
import type { BrowserCheck, BrowserTarget } from './browserRowTypes';
import type { BrowserCheckResult, CheckOf, Single } from './browserRowLane.types';
import { judgeText } from './pageText';
import type { TextCheckKind } from './pageText.types';

function single<T>(values: T[], label: string): Single<T> {
	if (values.length === 1) return { ok: true, value: values[0] };
	const error = `${label} target matched ${values.length} elements; expected exactly one.`;
	return { ok: false, result: { status: 'fail', error } };
}

async function checkVisible(page: Page, check: CheckOf<'visible'>): Promise<BrowserCheckResult> {
	const loc = locateTarget(page, check.target);
	const count = await loc.count();
	if (count > 1) return { status: 'fail', error: `visible target matched ${count} elements.` };
	return eq(count === 1 ? await loc.isVisible() : false, check.equals, 'visible');
}

async function checkText(page: Page, check: CheckOf<TextCheckKind>): Promise<BrowserCheckResult> {
	if (check.equals === undefined) return judgeText(check.kind, '', check.equals);
	const loc = locateTarget(page, check.target);
	const got = single(await loc.evaluateAll((els) => els.map((e) => e.textContent ?? '')), 'text');
	return got.ok ? judgeText(check.kind, got.value, check.equals) : got.result;
}

async function checkValue(page: Page, check: CheckOf<'value'>): Promise<BrowserCheckResult> {
	const loc = locateTarget(page, check.target);
	const values = await loc.evaluateAll((els) =>
		els.map((e) => ('value' in e ? String((e as HTMLInputElement).value) : null))
	);
	const got = single(values, 'value');
	if (!got.ok) return got.result;
	if (got.value === null) return { status: 'fail', error: 'value target has no value property.' };
	return eq(got.value, check.equals, 'value');
}

async function readAttr(page: Page, target: BrowserTarget, name: string) {
	const loc = locateTarget(page, target);
	return single(
		await loc.evaluateAll((els, n) => els.map((e) => e.getAttribute(n)), name),
		`attr ${name}`
	);
}

async function checkAttr(page: Page, check: CheckOf<'attr'>): Promise<BrowserCheckResult> {
	const got = await readAttr(page, check.target, check.name);
	return got.ok ? eq(got.value, check.equals, `attr ${check.name}`) : got.result;
}

async function checkHasAttr(page: Page, check: CheckOf<'hasAttr'>): Promise<BrowserCheckResult> {
	const got = await readAttr(page, check.target, check.name);
	return got.ok ? eq(got.value !== null, check.equals, `hasAttr(${check.name})`) : got.result;
}

async function checkCount(page: Page, check: CheckOf<'count'>): Promise<BrowserCheckResult> {
	return eq(await locateTarget(page, check.target).count(), check.equals, 'count');
}

export const DOM_CHECKS: {
	[K in BrowserCheck['kind']]?: (page: Page, check: CheckOf<K>) => Promise<BrowserCheckResult>;
} = {
	count: checkCount,
	visible: checkVisible,
	text: checkText,
	textStartsWith: checkText,
	textContains: checkText,
	value: checkValue,
	attr: checkAttr,
	hasAttr: checkHasAttr
};
