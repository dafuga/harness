// @harness-uid u_c2a7qdshra
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import { CommitTreeAdapter } from '../../adapters/git-source-history/CommitTreeAdapter';
import { GitAdapter } from '../../adapters/git-source-history/GitAdapter';
import { ExpectedCliError } from '../../core/development-tooling/errors';
import type {
	ModulePlan,
	ModuleProject,
	ModuleProjectStatus,
	ModuleQueueProgress,
	ModuleSources,
	ModuleStatus,
	ResolvedSource
} from './module-status-service/moduleStatus.types';
import { readHarnessPlan } from './module-status-service/readHarnessPlan';
import { readHarborPlan } from './module-status-service/readHarborPlan';
import { readModuleQueues } from './module-status-service/readModuleQueues';

const projects = ['harness', 'harbor'] as const;

/** Read committed plans, source proof and local fleet queue replicas without contacting Git remotes. */
export class ModuleStatusService {
	constructor(private readonly sources: ModuleSources = {}) {}

	async read(now: number = Date.now()): Promise<ModuleStatus> {
		return {
			asOf: new Date(now).toISOString(),
			projects: await Promise.all(
				projects.map((project) => readProject(project, this.source(project), now))
			)
		};
	}

	private source(project: ModuleProject): ResolvedSource {
		const options = this.sources[project] ?? {};
		const prefix = project === 'harness' ? 'HARNESS_MODULE_STATUS' : 'HARBOR_MODULE_STATUS';
		return {
			root:
				options.root ??
				process.env[`${prefix}_ROOT`] ??
				join(homedir(), 'projects', project === 'harness' ? 'harness' : 'harbor-app'),
			planRef: options.planRef ?? process.env[`${prefix}_PLAN_REF`],
			queues: options.queues ?? process.env[`${prefix}_QUEUES`]?.split(delimiter).filter(Boolean)
		};
	}
}

async function readProject(
	project: ModuleProject,
	source: ResolvedSource,
	now: number
): Promise<ModuleProjectStatus> {
	let mainRevision: string | null = null;
	try {
		const git = new GitAdapter(source.root);
		const main = await git.attempt([
			'rev-parse',
			'--verify',
			'--quiet',
			'refs/remotes/origin/main^{commit}'
		]);
		const tree = await CommitTreeAdapter.open(source.root, main ?? 'refs/heads/main');
		mainRevision = tree.revision;
		const readPlan = project === 'harness' ? readHarnessPlan : readHarborPlan;
		const plannedTree = source.planRef
			? await CommitTreeAdapter.open(source.root, source.planRef)
			: tree;
		const plan = await readPlan(plannedTree);
		if (plannedTree.revision !== tree.revision)
			plan.landed = await readLandedOnMain(readPlan, tree, plan.total);
		const row = summarize(
			project,
			tree.revision,
			plan,
			await readModuleQueues(source, plan, now, tree.revision)
		);
		return { ...row, planRevision: plannedTree.revision };
	} catch {
		return unavailableProject(
			project,
			mainRevision,
			mainRevision ? 0 : (source.queues?.length ?? 0) + 1
		);
	}
}

async function readLandedOnMain(
	readPlan: (tree: CommitTreeAdapter) => Promise<ModulePlan>,
	tree: CommitTreeAdapter,
	total: Set<string>
) {
	try {
		const mainPlan = await readPlan(tree);
		return new Set([...mainPlan.landed].filter((id) => total.has(id)));
	} catch (error) {
		if (error instanceof ExpectedCliError) return new Set<string>();
		throw error;
	}
}

function unavailableProject(
	project: ModuleProject,
	main: string | null,
	queuesUnavailable: number
): ModuleProjectStatus {
	return {
		project,
		main,
		planRevision: null,
		total: null,
		unscoped: 0,
		contracts: null,
		modules: null,
		lastHour: [],
		etaHours: null,
		queueRevisions: [],
		queuesUnavailable,
		unmatchedJobs: 0
	};
}

function summarize(
	project: ModuleProject,
	main: string,
	plan: ModulePlan,
	queue: ModuleQueueProgress
): ModuleProjectStatus {
	const reviewed = plan.reviewed;
	const written = new Set([...plan.written, ...queue.written, ...reviewed]);
	const exempt = [...plan.exempt].filter((id) => !written.has(id)).length;
	const landed = new Set([...plan.landed, ...queue.landed]);
	const built = new Set([...landed, ...queue.built]);
	const eligible = [...plan.total].filter(
		(id) => !built.has(id) && (!plan.exempt.has(id) || written.has(id))
	);
	const hasQueue = queue.revisions.length > 0;
	const hourly = queue.lastHour.reduce((sum, device) => sum + device.built, 0);
	let etaHours = hourly > 0 ? eligible.length / hourly : null;
	if (eligible.length === 0 && plan.unscoped === 0) etaHours = 0;
	return {
		project,
		main,
		planRevision: main,
		total: plan.total.size,
		unscoped: plan.unscoped,
		contracts: {
			written: written.size,
			reviewed: reviewed.size,
			missing: plan.total.size - written.size - exempt,
			exempt
		},
		modules: {
			built: built.size,
			landed: landed.size,
			failed: queueCount(queue.failed, hasQueue, built, queue.queued, queue.running),
			queued: queueCount(queue.queued, hasQueue, built, queue.running),
			running: queueCount(queue.running, hasQueue, built)
		},
		lastHour: queue.lastHour,
		etaHours,
		queueRevisions: queue.revisions,
		queuesUnavailable: queue.unavailable,
		unmatchedJobs: queue.unmatched
	};
}

function queueCount(ids: Set<string>, available: boolean, ...exclude: Set<string>[]) {
	return available ? [...ids].filter((id) => !exclude.some((set) => set.has(id))).length : null;
}
