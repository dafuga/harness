import {
	mergeAliases,
	mergeNotes,
	upsertEntry
} from '../../../src/commands/development-tooling/build-command/componentRegistry';
import type {
	RegistryClaim,
	RegistryPort,
	RegistryRow
} from '../../../src/commands/development-tooling/build-command/componentRegistry.types';
import {
	markSharedParts,
	withPlanMarks
} from '../../../src/commands/development-tooling/build-command/componentRegistryPlan';
import { runListedBuild } from '../../../src/commands/development-tooling/build-command/componentRegistryRun';
import type { ExistingVerdict } from '../../../src/commands/development-tooling/build-command/buildLayout.types';
import type {
	BuildPart,
	TaskBuildPorts,
	PublishedPlan,
	WorkerOutcome
} from '../../../src/commands/development-tooling/build-command/buildTask.types';
import { layoutFiles, layoutPlanFixture, layoutRow } from './buildLayoutFixture';
import { fakePorts, receiptFixture } from './buildTaskFixture';

/** The page of the fixture plan: the owner of what its plan proposes. */
export const me = 'HubListsPage';
export const hub = 'packages/hub';

/** One row of the list: a component a build passed, on the shared branch, unless told otherwise. */
export function registryRow(
	component: string,
	owner: string,
	more: Partial<RegistryRow> = {}
): RegistryRow {
	const target = `${layoutFiles}/${component}.svelte`;
	return {
		...{ component, target, files: [target], owner, status: 'EXISTING' },
		...{ branch: 'build/integration-4dec', commit: `c0de${component.length}` },
		...{ at: '2026-12-04T15:00:00.000Z', from: 'file' },
		...more
	};
}

/** A component another page's plan proposed and no build has passed yet. */
export const plannedRow = (component: string, owner: string) =>
	registryRow(component, owner, { status: 'PLANNED', commit: undefined, from: 'ref' });

/** The Lists plan with the shared page header and a status chip its table shows. */
export function registryPlanFixture(name = me): PublishedPlan {
	const plan = layoutPlanFixture([layoutRow('PageHeader', 'Page header', { usedBy: [name] })]);
	const chip = { name: 'Status chip', description: 'State of a list', usedBy: ['Lists table'] };
	const main = plan.main.map((part) => ({
		...part,
		name: part.name === plan.name ? name : part.name,
		usedBy: part.usedBy.map((user) => (user === plan.name ? name : user))
	}));
	return { ...plan, name, main, shared: [...plan.shared, chip] };
}

function applyFakeAlias(rows: RegistryRow[], target: string, alias: string, note: string) {
	const row = rows.find((entry) => entry.target === target);
	if (!row) return false;
	const aliases = mergeAliases(row.aliases, [alias]);
	if (aliases.length === (row.aliases?.length ?? 0)) return true;
	row.aliases = aliases;
	row.note = mergeNotes(row.note, note);
	return true;
}

/**
 * The list in memory, shared by every plan and build of a test: `rows` is what it holds, `lost`
 * the components another page's plan wins in the same moment. `as` gives one page's port to it.
 */
export function fakeRegistry(
	rows: RegistryRow[],
	lost: string[] = [],
	ownerLive?: (owner: string) => boolean
) {
	const calls: string[] = [];
	const put = (owner: string, claim: RegistryClaim, more: Partial<RegistryRow>) => {
		const row = {
			...registryRow(claim.component, owner, {
				target: claim.target,
				files: claim.files,
				...(claim.crop ? { crop: claim.crop } : {}),
				...(claim.aliases ? { aliases: claim.aliases } : {}),
				...(claim.note ? { note: claim.note } : {})
			}),
			...more
		};
		rows.splice(0, rows.length, ...(upsertEntry(rows, row) as RegistryRow[]));
	};
	const as = (owner: string): RegistryPort => ({
		view: async () => rows.map((row) => ({ ...row })),
		plan: async (claim, seen) => {
			calls.push(`plan ${claim.component} ${owner}`);
			const held = rows.some((row) => row.target === claim.target);
			const loses = lost.includes(claim.component) || (held && !seen);
			if (lost.includes(claim.component))
				put('HubHomePage', claim, { status: 'PLANNED', from: 'ref' });
			if (!loses) put(owner, claim, { status: 'PLANNED', commit: undefined, from: 'ref' });
			return !loses;
		},
		fetch: async (row) => void calls.push(`fetch ${row.component} ${row.commit}`),
		passed: async (claim) => {
			calls.push(`passed ${claim.component} ${claim.commit}`);
			put(owner, claim, { commit: 'ab12cd' });
			return { published: true, branch: 'build/integration-4dec', commit: 'ab12cd' };
		},
		failed: async (claim) => {
			calls.push(`failed ${claim.component} ${claim.evidence}`);
			put(owner, claim, { status: 'FAIL', from: 'ref' });
		},
		release: async (seen) => {
			calls.push(`release ${seen.component} ${owner}`);
			const held = rows.findIndex((row) => row.target === seen.target && row.from === 'ref');
			if (held >= 0) rows.splice(held, 1);
			return held >= 0;
		},
		alias: async (seen, alias, note) => (
			calls.push(`alias ${seen.component} ${alias}`),
			applyFakeAlias(rows, seen.target, alias, note)
		),
		...(ownerLive ? { ownerLive: async (page) => ownerLive(page) } : {})
	});
	return { as, calls, rows };
}

const seen: ExistingVerdict = { passed: true, detail: '3 rows seen' };
const kebab = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();

function buildRegistryPorts(
	plan: PublishedPlan,
	page: string,
	list: ReturnType<typeof fakeRegistry>,
	given: {
		fake: ReturnType<typeof fakePorts>;
		judged?: (part: BuildPart) => ExistingVerdict;
		change?: TaskBuildPorts['change'];
		testsOf?: TaskBuildPorts['testsOf'];
		handoff?: TaskBuildPorts['handoff'];
	}
) {
	const fixed = { rows: 'plan/part-rows.json', hash: 'ab12', out: '/tested' };
	const names = ['Page header', ...[...plan.main, ...plan.shared].map((part) => part.name)];
	const rows = JSON.stringify({ parts: names.map((part) => ({ part, rows: [] })), page: [] });
	const judgedFiles: string[] = [];
	const ports = {
		...given.fake.ports,
		judge: async () => fixed,
		source: async (path: string) => (path === fixed.rows ? rows : given.fake.ports.source(path)),
		judgeExisting: async (_: unknown, part: BuildPart) => {
			judgedFiles.push(part.target);
			return given.judged?.(part) ?? seen;
		},
		...(given.change ? { change: given.change } : {}),
		...(given.testsOf ? { testsOf: given.testsOf } : {}),
		...(given.handoff ? { handoff: given.handoff } : {}),
		registry: list.as(page)
	};
	return { judgedFiles, ports };
}

/**
 * One page planned and built on fake effects: its plan is marked against the list (which writes
 * its new shared parts as PLANNED), then built; every model call is a `work` call. `again` runs
 * the same build once more, as `harness build continue` does.
 */
export async function registryBuild(given: {
	rows?: RegistryRow[];
	list?: ReturnType<typeof fakeRegistry>;
	page?: string;
	lost?: string[];
	unmarked?: boolean;
	/** False plans the page and leaves its build to `again`. */
	start?: boolean;
	judged?: (part: BuildPart) => ExistingVerdict;
	change?: TaskBuildPorts['change'];
	testsOf?: TaskBuildPorts['testsOf'];
	/** The failure hand-off of this build, in place of the fake one. */
	handoff?: TaskBuildPorts['handoff'];
	outcome?: (module: string) => Partial<WorkerOutcome>;
	ownerLive?: (owner: string) => boolean;
}) {
	const page = given.page ?? me;
	const fake = fakePorts(given.outcome ?? {});
	const list = given.list ?? fakeRegistry(given.rows ?? [], given.lost, given.ownerLive);
	const saved = registryPlanFixture(page);
	const marks = await markSharedParts(list.as(page), saved, { page, package: hub });
	const plan = given.unmarked ? saved : withPlanMarks(saved, marks);
	const { ports, judgedFiles } = buildRegistryPorts(plan, page, list, {
		fake,
		judged: given.judged,
		change: given.change,
		testsOf: given.testsOf,
		handoff: given.handoff
	});
	const receipt = receiptFixture(plan);
	const again = () => runListedBuild(receipt, plan, ports, async () => undefined);
	const result = given.start === false ? receipt : await again();
	const part = (component: string) =>
		receipt.taskBuild!.parts.find((row) => row.component === component)!;
	/** Every model call and queued task for one component: a reused or awaited one has none. */
	const modelCalls = (component: string) => [
		...fake.calls.filter((call) => call.startsWith('work ') && call.includes(`.${component} `)),
		...fake.calls.filter((call) => call.startsWith('add ') && call.endsWith(kebab(component)))
	];
	const worked = () =>
		fake.calls
			.filter((call) => call.startsWith('work '))
			.map((call) => call.split(' ')[2].replace('hub.', ''));
	return { result, marks, part, modelCalls, worked, fake, list, judgedFiles, again };
}
