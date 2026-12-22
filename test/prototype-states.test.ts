import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import {
	copiedState,
	gapFinder,
	gapList,
	pageReports,
	readGaps,
	withGaps
} from '../scripts/shared-checks/TestFactory/prototypeStates';
import { regressionGate } from '../scripts/shared-checks/checkUnitGate';
import { unitJobs } from '../scripts/shared-checks/checkUnitJobs';
import { checkedManifest, referencePath } from '../scripts/shared-checks/checkUnitReferences';
import { toScore, TreeScores } from '../scripts/shared-checks/checkUnitScores';
import type { Manifest, Receipt, UnitJob } from '../scripts/shared-checks/checkUnitProtocol.types';

const root = fileURLToPath(new URL('..', import.meta.url));

function job(part: string, state: string, kind: 'page' | 'component' = 'page'): UnitJob {
	const id = `${kind}-${part}-${state}-phone`;
	return { id, files: [], shot: { id, part, kind, route: 'demo', state, viewport: 'phone' } };
}
/** Pictures by state; equal letters are equal pictures. */
function crops(...pictures: [UnitJob, string][]): Manifest['crops'] {
	return Object.fromEntries(
		pictures.map(([{ id, shot }, sha256]) => [
			id,
			{ ...shot!, file: `reference-crops/${id}.png`, sha256, bytes: 1, width: 1, height: 1 }
		])
	);
}
const passed = ({ id }: UnitJob, match = 95): Receipt => ({
	id,
	elapsedMs: 1,
	match,
	designPassed: match >= 90
});
const missing = ({ id }: UnitJob): Receipt => ({
	id,
	elapsedMs: 1,
	designPassed: false,
	error: 'Error: Missing prototype reference ' + id
});

const [normal, empty, loading, broken] = ['default', 'empty', 'loading', 'unavailable'].map(
	(state) => job('DemoPage', state)
) as [UnitJob, UnitJob, UnitJob, UnitJob];
const planned = {
	notInPrototype: { DemoPage: ['loading', 'default'] },
	notApplicable: { DemoPage: { unavailable: 'The page has no data to lose' } }
};

test('a named missing state has no score, is not passed and does not block', () => {
	const find = gapFinder(crops([normal, 'a']), planned);
	const rows = withGaps([missing(loading)], [loading], find);
	expect(rows[0]).toEqual({
		id: loading.id,
		elapsedMs: 1,
		gap: { kind: 'not-in-prototype', reason: 'The prototype has no picture of this state' }
	});
	const gate = regressionGate([loading], rows, new TreeScores([toScore(passed(loading))]));
	expect(gate).toMatchObject({ passed: true, blocking: [], known: [] });
	expect(gate.notInPrototype.map((row) => row.id)).toEqual([loading.id]);
});

test('a missing state nobody named fails and blocks', () => {
	const find = gapFinder(crops([normal, 'a']), planned);
	const rows = withGaps([missing(empty)], [empty], find);
	expect(rows[0]!.gap).toBeUndefined();
	expect(rows[0]!.error).toContain('not named in the approved plan');
	const gate = regressionGate([empty], rows, new TreeScores());
	expect(gate.passed).toBe(false);
	expect(gate.blocking[0]!.reason).toContain('not named');
});

test('a copied picture is found by its hash, without being named', () => {
	const pictures = crops([normal, 'a'], [empty, 'a'], [loading, 'b']);
	expect(copiedState(pictures, empty.id)).toBe('default');
	expect(copiedState(pictures, normal.id)).toBeUndefined();
	const find = gapFinder(pictures, {});
	const [copy] = withGaps([passed(empty)], [empty], find);
	expect(copy).not.toHaveProperty('match');
	expect(copy!.gap).toEqual({
		kind: 'not-in-prototype',
		reason: 'The picture is a copy of default'
	});
	expect(find(normal.shot!)).toBeUndefined();
});

test('other parts, kinds, screens and pages of the frame are no copies', () => {
	const part = job('OtherPage', 'empty');
	const component = job('DemoPage', 'empty', 'component');
	const desktop = { ...empty, id: empty.id + '-wide' };
	desktop.shot = { ...empty.shot!, id: desktop.id, viewport: 'desktop' };
	const frames = [job('AppShell', 'home-default', 'component')];
	frames.push(job('AppShell', 'tasks-empty', 'component'));
	frames.push(job('AppShell', 'home-empty', 'component'));
	const all = [normal, part, component, desktop, ...frames];
	const pictures = crops(...all.map((entry): [UnitJob, string] => [entry, 'same']));
	expect(all.filter((entry) => copiedState(pictures, entry.id)).map((entry) => entry.id)).toEqual([
		'component-AppShell-home-empty-phone'
	]);
});

test('a state with its own picture is scored and blocks when it gets worse, even when named', () => {
	const find = gapFinder(crops([normal, 'a'], [loading, 'b']), planned);
	const rows = withGaps([passed(loading, 80)], [loading], find);
	expect(rows[0]!.match).toBe(80);
	const base = new TreeScores([toScore(passed(loading, 95))]);
	expect(regressionGate([loading], rows, base).passed).toBe(false);
});

test('a page that crashes in a missing state still fails', () => {
	const find = gapFinder(crops([normal, 'a']), planned);
	const crashed = { ...missing(loading), error: 'Error: Browser error' };
	const rows = withGaps([crashed], [loading], find);
	expect(rows[0]!.error).toBe('Error: Browser error');
	expect(regressionGate([loading], rows, new TreeScores()).passed).toBe(false);
});

test('not applicable needs a written reason', () => {
	const pictures = crops([normal, 'a']);
	const state = (reason: string) =>
		gapFinder(pictures, { notApplicable: { DemoPage: { unavailable: reason } } })(broken.shot!);
	expect(state('No data')).toEqual({ kind: 'not-applicable', reason: 'No data' });
	expect(state('  ')).toBeUndefined();
});

test('a page with one state left never reads finished', () => {
	const card = job('DemoCard', 'default', 'component');
	const catalog = [normal, loading, broken, card];
	const components = () => ['DemoCard'];
	const measured = [passed(normal), missing(loading), missing(broken), passed(card)];
	const report = (pictures: [UnitJob, string][], rows = measured) => {
		const find = gapFinder(crops(...pictures), planned);
		return pageReports(catalog, withGaps(rows, catalog, find), find, components)[0]!;
	};
	const drawn: [UnitJob, string][] = [
		[normal, 'a'],
		[card, 'c']
	];
	expect(report(drawn)).toMatchObject({
		finished: false,
		notInPrototype: [loading.id],
		failing: []
	});
	expect(report([...drawn, [loading, 'a']]).finished).toBe(false);
	const all = [passed(normal), passed(loading), missing(broken), passed(card)];
	expect(report([...drawn, [loading, 'b']], all)).toMatchObject({
		finished: true,
		notApplicable: [broken.id]
	});
	const low = [passed(normal), passed(loading), missing(broken), passed(card, 80)];
	expect(report([...drawn, [loading, 'b']], low)).toMatchObject({
		finished: false,
		failing: [card.id]
	});
	expect(report([...drawn, [loading, 'b']], all.slice(0, 3))).toMatchObject({
		finished: false,
		notMeasured: 1
	});
});

test('the approved Hub plan names each missing state, and only states without a picture', () => {
	const dir = join(root, referencePath);
	const { crops: pictures } = checkedManifest(dir);
	const find = readGaps(root);
	const shots = unitJobs(root).flatMap((entry) => entry.shot ?? []);
	expect(shots.filter((shot) => !pictures[shot.id] && !find(shot))).toEqual([]);
	const { states } = JSON.parse(readFileSync(join(dir, 'plan.json'), 'utf8'));
	const named = Object.entries(states.notInPrototype as Record<string, string[]>);
	const stale = named.flatMap(([part, list]) =>
		list
			.filter((state) =>
				shots.every((shot) => shot.part !== part || shot.state !== state || pictures[shot.id])
			)
			.map((state) => `${part} ${state}`)
	);
	expect(stale).toEqual([]);
	const rows = shots.map(({ id }) => ({ id, elapsedMs: 0 }));
	const jobs = shots.map((shot) => ({ id: shot.id, shot, files: [] }));
	const listed = gapList(withGaps(rows, jobs, find), 'not-in-prototype').map((row) => row.id);
	expect(listed).toContain('page-SignInPage-empty-phone');
});
