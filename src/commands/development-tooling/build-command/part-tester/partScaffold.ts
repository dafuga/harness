// @harness-uid u_kw7hf3onif
import { auditAtomicComposition } from '../../../../audit/development-tooling/atomicComposition';
import type { AuditFile } from '../../../../audit/development-tooling/adapters/types';
import type { RowFailure } from './partTester.types';

const failure = (row: string, expected: string, seen: string): RowFailure => ({
	...{ row, check: 'scaffold', viewport: 'source' },
	...{ expected, seen }
});

/**
 * Pure: what a built part lost of the scaffold its task started from. A part seeded with the
 * package's atoms keeps its tier and atoms lines and writes native elements as atom calls: the
 * project's own audit rule, read here before the part can land.
 */
export function scaffoldFailures(source: string, target: string, scaffold?: string): RowFailure[] {
	if (scaffold !== 'atomic') return [];
	// The rule reads a file's path inside its package and its text, nothing else of the audit's file.
	const read: Pick<AuditFile, 'relativePath' | 'contents'> = {
		relativePath: 'src/components/' + target.split('/').at(-1),
		contents: source
	};
	const findings = auditAtomicComposition(read as AuditFile);
	const messages = (rule: string) =>
		findings.filter((finding) => finding.rule === rule).map((finding) => finding.message);
	const native = messages('atomic-native-element').map((text) =>
		text.replace(/^Use the shared atom for (.*)\.$/, '<$1>')
	);
	const unknown = messages('atomic-unknown-element');
	const lines =
		messages('atomic-tier-required').length || messages('atomic-definition-required').length;
	return [
		...(lines
			? [
					failure(
						target,
						"the scaffold's first two lines kept: <!-- @harness-tier … --> and <!-- @harness-atoms … -->",
						/@harness-tier/.test(source) ? 'no @harness-atoms line' : 'no @harness-tier line'
					)
				]
			: []),
		...(native.length
			? [
					failure(
						target,
						'every native element written as its atom call, as the scaffold does (<hx-div>, <hx-span>, <hx-svg-path> …)',
						`${native.length} native ${native.length === 1 ? 'tag' : 'tags'} without the hx- prefix: ${[...new Set(native)].join(', ')}`
					)
				]
			: []),
		...(unknown.length
			? [
					failure(
						target,
						'only atom calls the atom library defines',
						[...new Set(unknown)].join(' ')
					)
				]
			: [])
	];
}
