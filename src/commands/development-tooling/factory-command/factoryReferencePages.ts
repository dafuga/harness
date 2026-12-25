// @harness-uid u_kw7hf3onif
import type { FactoryRefFinding } from './factoryReferenceCli';

const pageKey = (name: string) =>
	name
		.toLowerCase()
		.replace(/^hub(?=[a-z])/, '')
		.replace(/page$/, '')
		.replace(/[^a-z0-9]/g, '');

/**
 * @pure Narrows a repo-wide check to the pages a UI page build is building. At build start the
 * pages' unused design-listed factories do not block (wiring them is the build's job); before
 * landing every finding on those pages blocks.
 */
export function uiPageCheckErrors(
	errors: FactoryRefFinding[],
	pages: string[],
	phase: 'build-start' | 'build-end'
): FactoryRefFinding[] {
	const built = new Set(pages.map(pageKey));
	return errors.filter(
		(f) =>
			!!f.page &&
			built.has(pageKey(f.page)) &&
			!(phase === 'build-start' && f.code === 'design-lists-unused-factory')
	);
}

/** @pure Why a reference check result stops the run; a UI page build is judged on its pages only. */
export function refCheckFailure(
	childBag: Record<string, unknown>,
	parent: { name: string; bag: Record<string, unknown> }
): string | undefined {
	if (childBag.valid === true) return undefined;
	const summary =
		typeof childBag.summary === 'string' ? childBag.summary : 'Factory reference check failed.';
	const scoped = childBag.valid === false && parent.name === 'UIBuildFactory';
	if (!scoped || !Array.isArray(parent.bag.parts)) return summary;
	const phase = parent.bag['factory-check-start'] ? 'build-end' : 'build-start';
	const all = Array.isArray(childBag.errors) ? (childBag.errors as FactoryRefFinding[]) : [];
	const errors = uiPageCheckErrors(all, parent.bag.parts.map(String), phase);
	const lines = errors.map((f) => `- [${f.code}] ${f.message}`).join('\n');
	return lines
		? `Factory reference check (${phase}) for the built pages: FAILED\n${lines}`
		: undefined;
}
