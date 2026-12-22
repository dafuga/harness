import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkGit } from '../checkGit';
import { checkedManifest, referencePath } from '../checkUnitReferences';
import { unitJobs } from '../checkUnitJobs';
import type { Manifest, Receipt, Shot, UnitJob } from '../checkUnitProtocol.types';
import design from '../../../packages/reports/src/lib/projects-sessions/hub-home/hubContracts.json' with { type: 'json' };
import type { PageReport, PlannedStates, PrototypeGap } from './prototypeStates.types';

export const missingReference = /Missing prototype reference(?! manifest)/;
/** What a comparison says about a picture. Anything else is a fault of the part itself. */
const comparisonOnly = /^(?:Error: )?(?:Missing prototype reference |Prototype target not reached)/;
export const lostPicture = 'This state lost its picture';
const order = ['default', 'empty', 'loading', 'unavailable'];

type FindGap = (shot: Shot) => PrototypeGap | undefined;

function rank(state: string) {
	const at = order.indexOf(state);
	return at < 0 ? order.length : at;
}

/** AppShell has a state per page, such as `home-empty`; only the same page's states compare. */
function split(shot: Pick<Shot, 'part' | 'state'>): [string, string] {
	const at = shot.part === 'AppShell' ? shot.state.indexOf('-') : -1;
	return at < 0 ? ['', shot.state] : [shot.state.slice(0, at), shot.state.slice(at + 1)];
}

/** @pure The state this one is an exact copy of. The first of the equal states keeps its picture. */
export function copiedState(crops: Manifest['crops'], id: string): string | undefined {
	const own = crops[id];
	if (!own) return undefined;
	const [page, state] = split(own);
	const before = (other: string) =>
		rank(other) - rank(state) || (other < state ? -1 : other > state ? 1 : 0);
	const equal = Object.values(crops).filter((crop) => {
		const [otherPage, other] = split(crop);
		return (
			crop.sha256 === own.sha256 &&
			crop.part === own.part &&
			crop.kind === own.kind &&
			crop.viewport === own.viewport &&
			otherPage === page &&
			before(other) < 0
		);
	});
	return equal.sort((a, b) => rank(split(a)[1]) - rank(split(b)[1]))[0]?.state;
}

/** @pure Whether a state is in the prototype. A picture of its own always counts, named or not. */
export function gapFinder(
	crops: Manifest['crops'],
	planned: PlannedStates,
	base: Manifest['crops'] = {}
): FindGap {
	const find = plannedGap(crops, planned);
	return (shot) => {
		const gap = find(shot);
		const lost = gap && base[shot.id] && !copiedState(base, shot.id);
		return lost ? { ...gap, lost } : gap;
	};
}

function plannedGap(crops: Manifest['crops'], planned: PlannedStates): FindGap {
	return ({ id, part, state }) => {
		const copy = copiedState(crops, id);
		if (crops[id] && !copy) return undefined;
		const reason = planned.notApplicable?.[part]?.[state]?.trim();
		if (reason) return { kind: 'not-applicable', reason };
		if (copy) return { kind: 'not-in-prototype', reason: `The picture is a copy of ${copy}` };
		return planned.notInPrototype?.[part]?.includes(state)
			? { kind: 'not-in-prototype', reason: 'The prototype has no picture of this state' }
			: undefined;
	};
}

/** The approved pictures of another commit; none when it has no manifest. */
function cropsAt(root: string, commit: string): Manifest['crops'] {
	const path = `${referencePath}/reference-crops.json`;
	if (!checkGit(root, ['ls-tree', '--name-only', commit, '--', path])) return {};
	return (JSON.parse(checkGit(root, ['show', `${commit}:${path}`])) as Manifest).crops;
}

/**
 * Compares the approved pictures now, so a copy cannot be missed. With the commit a change is
 * compared against, a state that had its own picture there is lost, whatever the plan names.
 */
export function readGaps(root: string, against?: string): FindGap {
	const dir = join(root, referencePath);
	const plan = join(dir, 'plan.json');
	if (!existsSync(plan)) return () => undefined;
	const { states = {} } = JSON.parse(readFileSync(plan, 'utf8')) as { states?: PlannedStates };
	const base = against ? cropsAt(root, against) : {};
	return gapFinder(checkedManifest(dir).crops, states, base);
}

/** @pure A state outside the prototype keeps no score; one that lost its picture fails. */
export function withGaps(rows: Receipt[], jobs: readonly UnitJob[], find: FindGap): Receipt[] {
	const shots = new Map(jobs.map((job) => [job.id, job.shot]));
	return rows.map((row) => {
		const shot = shots.get(row.id);
		const gap = shot && find(shot);
		if (gap) {
			const { id, host, elapsedMs, error } = row;
			const fault = error && !comparisonOnly.test(error) ? { error } : {};
			const kept = { id, elapsedMs, ...(host ? { host } : {}) };
			return gap.lost ? { ...kept, error: lostPicture, ...fault } : { ...kept, ...fault, gap };
		}
		return missingReference.test(row.error ?? '')
			? { ...row, error: `Missing prototype reference ${row.id}, not named in the approved plan` }
			: row;
	});
}

/** @pure The named list every report shows. */
export function gapList(rows: readonly Receipt[], kind: PrototypeGap['kind']) {
	return rows.flatMap(({ id, gap }) => (gap?.kind === kind ? [{ id, reason: gap.reason }] : []));
}

/** What a build can compare with a picture, and by name what it cannot. */
export function drawnJobs(root: string, jobs: UnitJob[]) {
	const find = readGaps(root);
	const drawn = jobs.filter((job) => !job.shot || !find(job.shot));
	const rows = jobs.map(({ id }) => ({ id, elapsedMs: 0 }));
	return { drawn, ...gapLists(withGaps(rows, jobs, find)) };
}

/** @pure Both lists, as every report carries them. */
export function gapLists(rows: readonly Receipt[]) {
	return {
		notInPrototype: gapList(rows, 'not-in-prototype'),
		notApplicable: gapList(rows, 'not-applicable')
	};
}

/** The components a page's approved contract lists. */
function pageComponents(route: string): readonly string[] {
	const pages = design.pages as Record<string, { own?: { c?: string[] } }>;
	return pages[route]?.own?.c ?? [];
}

/** @pure What is left of each page: its own states, its layout's and those of its components. */
export function pageReports(
	catalog: readonly UnitJob[],
	rows: readonly Receipt[],
	find: FindGap,
	components: (route: string) => readonly string[] = pageComponents
): PageReport[] {
	const measured = new Map(rows.map((row) => [row.id, row]));
	const shots = catalog.flatMap((job) => job.shot ?? []);
	const gapOf = (shot: Shot) => {
		const gap = find(shot);
		return gap?.lost ? undefined : gap;
	};
	const pages = new Map(
		shots.flatMap((shot) => (shot.kind === 'page' ? [[shot.part, shot.route] as const] : []))
	);
	return [...pages].flatMap(([page, route]) => {
		const own = new Set([page, ...components(route)]);
		const all = shots.filter(
			(shot) => own.has(shot.part) || (shot.part === 'AppShell' && shot.route === route)
		);
		if (!all.some((shot) => shot.part === page && measured.has(shot.id))) return [];
		const ids = (kind: PrototypeGap['kind']) =>
			all.filter((shot) => gapOf(shot)?.kind === kind).map((shot) => shot.id);
		const drawn = all.filter((shot) => !gapOf(shot));
		const seen = drawn.filter((shot) => measured.has(shot.id));
		const passes = ({ designPassed, error }: Receipt) => designPassed === true && !error;
		const faults = all.filter((shot) => gapOf(shot) && measured.get(shot.id)?.error);
		const failing = [...seen.filter((shot) => !passes(measured.get(shot.id)!)), ...faults];
		const notInPrototype = ids('not-in-prototype');
		const notMeasured = drawn.length - seen.length;
		return [
			{
				page,
				finished: !notInPrototype.length && !failing.length && !notMeasured,
				notInPrototype,
				notApplicable: ids('not-applicable'),
				failing: failing.map((shot) => shot.id),
				notMeasured
			}
		];
	});
}

/** The states without their own picture, and what is left of each measured page. */
export function prototypeReport(
	root: string,
	jobs: readonly UnitJob[],
	rows: readonly Receipt[],
	find: FindGap
) {
	if (!jobs.some((job) => job.shot)) return {};
	const pages = jobs.some((job) => job.shot?.kind === 'page');
	return { ...gapLists(rows), pages: pages ? pageReports(unitJobs(root), rows, find) : [] };
}
