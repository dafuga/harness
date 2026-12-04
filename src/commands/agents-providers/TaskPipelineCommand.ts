// @harness-uid u_uhvykfnveg
import { type Command, InvalidArgumentError } from 'commander';
import { loadPipelinePlan } from '../../workflows/agents-providers/task-pipeline/planLoader';
import {
	getPipelineStatus,
	resumeTaskPipeline,
	runTaskPipeline
} from '../../workflows/agents-providers/task-pipeline/pipelineEngine';
import { DEFAULT_QUOTA_STOP_PERCENT } from '../../workflows/agents-providers/task-pipeline/quotaGuard';
import type {
	PipelineResumeFlags,
	PipelineRunFlags
} from '../../workflows/agents-providers/task-pipeline/taskPipeline.types';

/** Deterministic module task pipeline CLI: zero coordinator model in the loop. */
export class TaskPipelineCommand {
	register(task: Command): void {
		const pipeline = task
			.command('pipeline')
			.description(
				'Deterministic module pipeline: DAG scheduling, auto-spawn, verify, escalate, land.'
			);
		this.registerPlan(pipeline);
		this.registerRun(pipeline);
		this.registerResume(pipeline);
		this.registerStatus(pipeline);
	}

	private registerPlan(pipeline: Command): void {
		pipeline
			.command('plan')
			.requiredOption('--plan <file>', 'Path to contracts.json module plan.')
			.option('--json', 'Print parsed DAG as JSON.')
			.description('Validate contracts.json and print computed topological order.')
			.action(async (flags: { plan: string; json?: boolean }) => {
				const plan = await loadPipelinePlan(flags.plan);
				console.log(JSON.stringify(plan, null, 2));
			});
	}

	private registerRun(pipeline: Command): void {
		pipeline
			.command('run')
			.requiredOption('--plan <file>', 'Path to contracts.json module plan.')
			.option('--tracker <id>', 'Override Tracker item ID for progress notes.')
			.option('--branch <ref>', 'Target git branch to land passing modules onto.')
			.option('--db <file>', 'Path to SQLite checkpoint database.')
			.option('--max-concurrency <n>', 'Max parallel module sessions.', parsePositiveInt, 3)
			.option(
				'--quota-stop <pct>',
				'Stop new launches at or above weekly quota percent.',
				parsePercent,
				DEFAULT_QUOTA_STOP_PERCENT
			)
			.option('--runner <mode>', 'Execution runner: local or tracker.', 'local')
			.option('--mock', 'Use deterministic network-free mock adapters (forbidden in production).')
			.option('--skip-review', 'Skip final one-shot integration review.')
			.option('--json', 'Print JSON summary.')
			.description('Execute module plan deterministically without a coordinator model session.')
			.action((flags: PipelineRunFlags) => this.executeRun(flags));
	}

	private registerResume(pipeline: Command): void {
		pipeline
			.command('resume')
			.requiredOption('--run <id>', 'Pipeline run ID from SQLite checkpoint.')
			.option('--db <file>', 'Path to SQLite checkpoint database.')
			.option('--mock', 'Use deterministic network-free mock adapters.')
			.option('--skip-review', 'Skip final one-shot integration review.')
			.option('--json', 'Print JSON summary.')
			.description('Resume an interrupted or held deterministic pipeline run from SQLite.')
			.action((flags: PipelineResumeFlags) => this.executeResume(flags));
	}

	private registerStatus(pipeline: Command): void {
		pipeline
			.command('status')
			.requiredOption('--run <id>', 'Pipeline run ID.')
			.option('--db <file>', 'Path to SQLite checkpoint database.')
			.option('--json', 'Print JSON summary.')
			.description('Read durable pipeline state from SQLite.')
			.action((flags: { run: string; db?: string }) =>
				console.log(JSON.stringify(getPipelineStatus(process.cwd(), flags.run, flags.db), null, 2))
			);
	}

	private async executeRun(flags: PipelineRunFlags): Promise<void> {
		const controller = new AbortController();
		const stop = () => controller.abort();
		process.once('SIGINT', stop);
		process.once('SIGTERM', stop);
		try {
			const summary = await runTaskPipeline(
				process.cwd(),
				{
					planPath: flags.plan,
					trackerItem: flags.tracker,
					baseBranch: flags.branch,
					dbPath: flags.db,
					maxConcurrency: flags.maxConcurrency,
					quotaStopPercent: flags.quotaStop,
					runner: flags.runner === 'tracker' ? 'tracker' : 'local',
					mock: flags.mock,
					skipIntegrationReview: flags.skipReview
				},
				controller.signal
			);
			console.log(JSON.stringify(summary, null, 2));
			if (summary.run.status !== 'succeeded') process.exitCode = 1;
		} finally {
			process.off('SIGINT', stop);
			process.off('SIGTERM', stop);
		}
	}

	private async executeResume(flags: PipelineResumeFlags): Promise<void> {
		const controller = new AbortController();
		const stop = () => controller.abort();
		process.once('SIGINT', stop);
		process.once('SIGTERM', stop);
		try {
			const summary = await resumeTaskPipeline(
				process.cwd(),
				flags.run,
				{ dbPath: flags.db, mock: flags.mock, skipIntegrationReview: flags.skipReview },
				controller.signal
			);
			console.log(JSON.stringify(summary, null, 2));
			if (summary.run.status !== 'succeeded') process.exitCode = 1;
		} finally {
			process.off('SIGINT', stop);
			process.off('SIGTERM', stop);
		}
	}
}

function parsePositiveInt(value: string): number {
	const parsed = Number(value);
	if (!/^\d+$/.test(value) || parsed < 1 || parsed > 32) {
		throw new InvalidArgumentError('Expected an integer from 1 to 32.');
	}
	return parsed;
}

function parsePercent(value: string): number {
	const parsed = Number(value);
	if (!/^\d+$/.test(value) || parsed < 1 || parsed > 100) {
		throw new InvalidArgumentError('Expected an integer percent from 1 to 100.');
	}
	return parsed;
}
