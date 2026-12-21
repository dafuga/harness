// @harness-uid u_g3e6irgwh7
import type { Command } from 'commander';
import { hostMemory } from '../../services/execution-runtimes/resource-queue-service/resource-monitor-service/host-resources-adapter/hostMemory';
import {
	appSlots,
	pageJobs,
	appReview,
	collectProposal,
	exportProposals,
	activeAppReview
} from './appBuildWorker';
import { buildTiming, phase, syncPhase, timingDirectory } from './buildTiming';
import { approvedBuild } from '../../../scripts/shared-checks/checkUnitBuildReference';
import { readReference } from '../../../scripts/shared-checks/checkUnitReferences';
import { runSelection } from '../../../scripts/shared-checks/checkUnitRun';
import { checkGit } from '../../../scripts/shared-checks/checkGit';
import { runUiCommand } from '../../commands/development-tooling/factory-command/uiCommandFactory';

/**
 * Missing prototype crops block a build. A job with no approved build reference is not a blocker:
 * it builds against its prototype crop, and its first capture at or above the design target
 * proposes the build reference for the batch review in Hub Compare.
 */
export function appGate(
	root: string,
	pages: string[],
	reference = readReference,
	build = approvedBuild
) {
	const blockers: string[] = [];
	const pendingReferences: string[] = [];
	for (const job of pageJobs(root, pages)) {
		try {
			reference(root, job.shot!);
			if (!build(job.id)) pendingReferences.push(job.id);
		} catch (error) {
			blockers.push(job.id + ' ' + String(error));
		}
	}
	return { blockers, pendingReferences };
}

interface Options {
	pages: string[];
	item?: string;
	inputs?: string;
	verifyOnly?: boolean;
	dryRun?: boolean;
	share?: string;
	out?: string;
	publish?: boolean;
}
async function dispatch(name: string, options: Options, out: string) {
	const root = process.cwd(),
		pages = options.pages;
	const commit = checkGit(root, ['rev-parse', 'HEAD']);
	const memory = await phase('memory', () => hostMemory());
	const slots =
		memory.memoryPressure === 'normal'
			? Math.min(
					appSlots(
						process.platform,
						memory.memoryAvailableBytes / 2 ** 30,
						memory.memoryTotalBytes / 2 ** 30
					),
					pages.length
				)
			: 0;
	const { blockers, pendingReferences } = syncPhase('prototype', () => appGate(root, pages));
	const info = { commit, pages, slots, blockers, pendingReferences };
	if (options.dryRun) return { ...info, status: 'preview' };
	if (!slots) return { ...info, status: 'blocked', reason: 'Insufficient free RAM' };
	const review = appReview(root, pages, out);
	if (options.verifyOnly) {
		const result = await activeAppReview.run(review, () =>
			phase('units', () =>
				runSelection(root, { commit, pages, share: options.share, design: true })
			)
		);
		for (const row of result.rows) collectProposal(review, row);
		return {
			...info,
			status: result.passed ? 'verified' : 'blocked',
			proposals: syncPhase('report', () => exportProposals(review)),
			result
		};
	}
	if (blockers.length)
		return { ...info, status: 'blocked', reason: 'Missing prototype references' };
	if (!options.item || !options.inputs) throw Error('Build requires --item and --inputs');
	const receipt = await activeAppReview.run(review, () =>
		runUiCommand('page', name, {
			item: options.item,
			inputs: options.inputs,
			parts: pages,
			concurrency: slots,
			model: 'muse-ember-1.1',
			maxModel: 'muse-ember-1.1',
			publish: options.publish,
			out: options.out
		})
	);
	return {
		...info,
		proposals: syncPhase('report', () => exportProposals(review)),
		receipt,
		status: 'landing' in receipt && receipt.landing?.status === 'landed' ? 'landed' : 'blocked'
	};
}

export function registerAppBuild(build: Command) {
	build
		.command('app <name>')
		.description('Build approved pages in dependency waves and land one batch.')
		.requiredOption('--pages <pages...>', 'Registered page names')
		.option('--item <id>')
		.option('--inputs <file>')
		.option('--out <dir>')
		.option('--no-publish')
		.option('--verify-only', 'Measure all requested pages and layouts without edits or landing')
		.option('--dry-run', 'List blockers and the memory budget')
		.option('--json')
		.option('--share <mode>', 'Use all to distribute verification across the configured pools')
		.action(async (name: string, options: Options) => {
			const out = timingDirectory(options.out);
			const result = await buildTiming(name, () => dispatch(name, options, out), out);
			console.log(JSON.stringify(result, null, 2));
			if (result.status === 'blocked') process.exitCode = 1;
		});
}
