import type {
	RegistryClaim,
	RegistryPort,
	RegistryRow,
	RegistrySwitches
} from '../../../src/commands/development-tooling/build-command/componentRegistry.types';
import { runTaskBuild } from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import type { ExistingVerdict } from '../../../src/commands/development-tooling/build-command/buildLayout.types';
import type {
	BuildPart,
	PublishedPlan,
	WorkerOutcome
} from '../../../src/commands/development-tooling/build-command/buildTask.types';
import { layoutFiles, layoutPlanFixture, layoutRow } from './buildLayoutFixture';
import { fakePorts, receiptFixture } from './buildTaskFixture';

/** The item the fixture build runs under: the owner of what it reserves. */
export const me = 'zv81my49pj';

/** One registry row: a component another batch passed, on the shared branch, unless told otherwise. */
export function registryRow(
	component: string,
	owner: string,
	more: Partial<RegistryRow> = {}
): RegistryRow {
	const target = `${layoutFiles}/${component}.svelte`;
	return {
		...{ component, target, files: [target], owner, status: 'PASS' },
		...{ branch: 'build/integration-4dec', commit: `c0de${component.length}` },
		...{ at: '2026-12-04T15:00:00.000Z', from: 'file' },
		...more
	};
}

/** The Lists plan with the shared page header and a status chip its table shows. */
export function registryPlanFixture(): PublishedPlan {
	const plan = layoutPlanFixture([layoutRow('PageHeader', 'Page header')]);
	const chip = { name: 'Status chip', description: 'State of a list', usedBy: ['Lists table'] };
	return { ...plan, shared: [...plan.shared, chip] };
}

/** An in-memory registry: `rows` is what it holds, `lost` the reservations another run wins. */
export function fakeRegistry(rows: RegistryRow[], lost: string[] = []) {
	const calls: string[] = [];
	const said = (word: string, claim: RegistryClaim) =>
		void calls.push(`${word} ${claim.component}${claim.commit ? ' ' + claim.commit : ''}`);
	const port: RegistryPort = {
		view: async () => rows,
		reserve: async (claim) => (said('reserve', claim), !lost.includes(claim.component)),
		fetch: async (row) => void calls.push(`fetch ${row.component} ${row.commit}`),
		passed: async (claim) => {
			said('passed', claim);
			return { published: true, branch: 'build/integration-4dec', commit: 'ab12cd' };
		},
		failed: async (claim) => said('failed', claim)
	};
	return { port, calls };
}

const seen: ExistingVerdict = { passed: true, detail: '3 rows seen' };

/** A build of the registry plan on fake effects: every model call is a `work` call. */
export async function registryBuild(given: {
	rows: RegistryRow[];
	lost?: string[];
	judged?: (part: BuildPart) => ExistingVerdict;
	outcome?: (module: string) => Partial<WorkerOutcome>;
	switches?: RegistrySwitches;
	exists?: (path: string) => boolean;
}) {
	const fake = fakePorts(given.outcome ?? {});
	const registry = fakeRegistry(given.rows, given.lost);
	const plan = registryPlanFixture();
	const fixed = { rows: 'plan/part-rows.json', hash: 'ab12', out: '/tested' };
	const names = ['Page header', ...[...plan.main, ...plan.shared].map((part) => part.name)];
	const rows = JSON.stringify({ parts: names.map((part) => ({ part, rows: [] })), page: [] });
	const judgedFiles: string[] = [];
	const ports = {
		...fake.ports,
		judge: async () => fixed,
		source: async (path: string) => (path === fixed.rows ? rows : '<p>part</p>'),
		judgeExisting: async (_: unknown, part: BuildPart) => {
			judgedFiles.push(part.target);
			return given.judged?.(part) ?? seen;
		},
		registry: registry.port
	};
	const receipt = receiptFixture(plan, given.exists ? { exists: given.exists } : {});
	if (given.switches) receipt.taskBuild!.registry = given.switches;
	const result = await runTaskBuild(receipt, plan, ports, async () => undefined);
	const part = (component: string) =>
		result.taskBuild!.parts.find((row) => row.component === component)!;
	/** Every model call and queued task for one component: a reused or awaited one has none. */
	const modelCalls = (component: string) => [
		...fake.calls.filter((call) => call.startsWith('work ') && call.includes(`.${component} `)),
		...fake.calls.filter((call) => call.startsWith('add ') && call.endsWith(kebab(component)))
	];
	const worked = fake.calls
		.filter((call) => call.startsWith('work '))
		.map((call) => call.split(' ')[2].replace('hub.', ''));
	return { result, part, modelCalls, worked, fake, registry: registry.calls, judgedFiles };
}

const kebab = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
