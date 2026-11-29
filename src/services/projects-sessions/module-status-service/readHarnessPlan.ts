// @harness-uid u_7loeenu5rm
import type { CommitTreeAdapter } from '../../../adapters/git-source-history/CommitTreeAdapter';
import { ExpectedCliError } from '../../../core/development-tooling/errors';
import type { ModulePlan } from './moduleStatus.types';
import { passedContractReview } from './contractReview';

const wavePath = /^specification\/loops\/fine-grained-module-contracts\/wave-\d+\.json$/;
const unitPath = /^specification\/units\/[^/]+\.json$/;
const exampleManifest = /^specification\/scenarios\/examples-.+\.json$/;
const exampleTest = /^(?:packages\/[^/]+\/)?test\/examples\//;

interface RegisteredContract {
	id: string;
	status?: string;
	contract?: { origin?: string; verified_by?: unknown };
	verified_by?: unknown;
}

interface Wave {
	contracts?: Array<{ unit: string; review?: unknown; verified_by?: unknown }>;
	skipped?: Array<{ unit: string }>;
}

export async function readHarnessPlan(tree: CommitTreeAdapter): Promise<ModulePlan> {
	const files = (await tree.list()).map((item) => item.path);
	const [units, waves] = await Promise.all([
		readJsonFiles<RegisteredContract>(
			tree,
			files.filter((file) => unitPath.test(file))
		),
		readJsonFiles<Wave>(
			tree,
			files.filter((file) => wavePath.test(file))
		)
	]);
	if (!units.length) throw new ExpectedCliError('Harness unit registry unavailable');
	const active = units.filter((unit) => unit.status === 'active');
	const total = new Set(active.map((unit) => unit.id));
	const contracts = readContractStatus(active, waves, total);
	const landed = await readLandedExamples(tree, files, total);
	return { total, ...contracts, landed, unscoped: 0 };
}

function readContractStatus(active: RegisteredContract[], waves: Wave[], total: Set<string>) {
	const written = new Set(
		active.filter((unit) => unit.contract?.origin === 'declared').map((unit) => unit.id)
	);
	const reviewed = new Set(
		active
			.filter((unit) => passedContractReview(unit.verified_by ?? unit.contract?.verified_by))
			.map((unit) => unit.id)
	);
	const exempt = new Set<string>();
	for (const wave of waves) {
		for (const item of wave.contracts ?? []) {
			if (!total.has(item.unit)) continue;
			written.add(item.unit);
			if (passedContractReview(item.review ?? item.verified_by)) reviewed.add(item.unit);
		}
		for (const item of wave.skipped ?? []) {
			if (total.has(item.unit)) exempt.add(item.unit);
		}
	}
	return { written, reviewed, exempt };
}

async function readLandedExamples(tree: CommitTreeAdapter, files: string[], total: Set<string>) {
	const paths = new Set(files);
	const examples = files.filter((file) => exampleManifest.test(file));
	const manifests = await readJsonFiles<{ units?: string[]; tests?: Array<{ target?: string }> }>(
		tree,
		examples
	);
	const landed = new Set<string>();
	for (const manifest of manifests) {
		const pathsInTests = (manifest.tests ?? []).flatMap((test) => test.target?.split(/\s+/) ?? []);
		const checkedIn = pathsInTests.some((path) => exampleTest.test(path) && paths.has(path));
		if (!checkedIn) continue;
		for (const id of manifest.units ?? []) if (total.has(id)) landed.add(id);
	}
	return landed;
}

async function readJsonFiles<T>(tree: CommitTreeAdapter, files: string[]): Promise<T[]> {
	return Promise.all(files.map(async (file) => JSON.parse(await tree.read(file)) as T));
}
