import { expect, it } from 'vitest';
import { pickScope, type ScopeInput } from '../scripts/shared-checks/TestFactory/checkUnitScope';

const access = 'packages/relay/src/access.ts';
const row = 'packages/hub/src/components/ListRow.svelte';
const shot = (part: string) => ({
	id: part + '-phone',
	files: [],
	shot: { part, kind: 'component', route: '/', state: 'default', viewport: 'phone' }
});
const test = (file: string) => ({ id: file, files: [file], testFile: file });
const rowTest = 'packages/hub/test/factories/row.test.ts';
const architecture = 'test/hub-architecture.test.ts';
const safety = [
	'packages/relay/test/access.test.ts',
	'packages/relay/test/pairing.test.ts',
	'packages/hub/test/vault.test.ts'
];
const input = {
	jobs: [
		shot('ListRow'),
		shot('TaskCard'),
		test(rowTest),
		test(architecture),
		...safety.map(test),
		test('test/something-old.test.ts')
	],
	units: [
		{ name: 'ListRow', paths: [row] },
		{ name: 'TaskCard', paths: ['packages/hub/src/components/TaskCard.svelte'] }
	],
	imports: new Map([[rowTest, [row]]]),
	safety,
	workspaces: ['root', 'hub', 'relay', 'factory-runtime']
} as unknown as ScopeInput;

it("part runs the named parts' own tests and pictures, and refuses an unknown name", () => {
	const picked = pickScope('part', input, [], ['ListRow']);
	expect(picked.units).toEqual(['ListRow-phone', rowTest]);
	expect(picked.types).toEqual([]);
	expect(picked.leftOut.map((left) => left.what)).toEqual([
		'pictures',
		'tests and factory steps',
		'old tests'
	]);
	expect(() => pickScope('part', input, [], ['Nothing'])).toThrow('Unknown parts: Nothing');
});

it('changed runs what the change touches, the architecture check and its types', () => {
	const picked = pickScope('changed', input, [row]);
	expect(picked.units).toEqual(['ListRow-phone', rowTest, architecture, safety[2]]);
	expect(picked.types).toEqual(['types:hub']);
	expect(picked.parts).toEqual(['ListRow']);
});

it('page runs everything once, without the old tests', () => {
	const picked = pickScope('page', input, []);
	expect(picked.units).toHaveLength(input.jobs.length - 1);
	expect(picked.types).toEqual(['types:root', 'types:hub', 'types:relay', 'types:factory-runtime']);
});

it('a changed access file always brings its safety files', () => {
	const units = pickScope('changed', input, [access]).units;
	expect(units).toEqual([architecture, safety[0], safety[1]]);
	// An area nobody knows brings the whole set.
	const unknown = pickScope('changed', input, ['packages/new-thing/src/access.ts']).units;
	expect(unknown).toEqual([architecture, ...safety]);
});

it('an area with no safety file of its own brings the whole set', () => {
	const units = pickScope('changed', input, ['packages/factory-runtime/src/checkAccess.ts']).units;
	expect(units).toEqual([architecture, ...safety]);
});

it('a change of settings only still runs checks: its area, or at the root everything', () => {
	const changed = (file: string) => pickScope('changed', input, [file]).units;
	expect(changed('packages/relay/wrangler.toml')).toEqual([architecture, safety[0], safety[1]]);
	for (const file of ['harness.hub-architecture.json', 'package.json', 'bun.lock'])
		expect(changed(file)).toEqual([architecture, ...safety]);
	expect(changed('docs/notes.md')).toEqual([architecture]);
});
