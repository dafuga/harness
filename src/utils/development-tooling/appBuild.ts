// @harness-uid u_g3e6irgwh7
import type { AppBuildOptions as Options } from './appBuild.types';
import type { Command } from 'commander';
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
import { drawnJobs } from '../../../scripts/shared-checks/TestFactory/prototypeStates';
import { readReference } from '../../../scripts/shared-checks/checkUnitReferences';
import { runSelection } from '../../../scripts/shared-checks/checkUnitRun';
import { checkGit } from '../../../scripts/shared-checks/checkGit';
import { runUiCommand } from '../../commands/development-tooling/factory-command/uiCommandFactory';

/**
 * A missing prototype crop blocks a build unless the approved plan names that state. A job without
 * an approved build reference builds against its crop; its first good capture proposes one.
 */
export function appGate(
	root: string,
	pages: string[],
	reference = readReference,
	build = approvedBuild
) {
	const blockers: string[] = [];
	const pendingReferences: string[] = [];
	const { drawn, ...undrawn } = drawnJobs(root, pageJobs(root, pages));
	for (const job of drawn) {
		try {
			reference(root, job.shot!);
			if (!build(job.id)) pendingReferences.push(job.id);
		} catch (error) {
			blockers.push(job.id + ' ' + String(error));
		}
	}
	return { blockers, pendingReferences, ...undrawn };
}

type MemoryProbe = () => Promise<{
	memoryPressure: string;
	memoryAvailableBytes: number;
	memoryTotalBytes: number;
}>;
async function availableSlots(hostMemory: MemoryProbe, count: number) {
	const memory = await phase('memory', () => hostMemory());
	return memory.memoryPressure === 'normal'
		? Math.min(
				appSlots(
					process.platform,
					memory.memoryAvailableBytes / 2 ** 30,
					memory.memoryTotalBytes / 2 ** 30
				),
				count
			)
		: 0;
}
async function verifyPages(review: ReturnType<typeof appReview>, commit: string, options: Options) {
	const root = review.root,
		pages = options.pages;
	const result = await phase('units', () =>
		runSelection(root, {
			commit,
			pages,
			share: options.share,
			design: true,
			dev: !!options.verifyOnly
		})
	);
	for (const row of result.rows) collectProposal(review, row);
	return {
		status: result.passed ? 'verified' : 'blocked',
		proposals: syncPhase('report', () => exportProposals(review)),
		result
	};
}
async function runPageBuild(
	name: string,
	pages: string[],
	slots: number,
	options: Options,
	review: ReturnType<typeof appReview>
) {
	if (!options.item || !options.inputs) throw Error('Build requires --item and --inputs');
	return activeAppReview.run(review, () =>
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
}

export async function appBuild(name: string, options: Options, out: string, hostMemory: MemoryProbe) {
	const root = process.cwd(),
		pages = options.pages;
	const commit = checkGit(root, ['rev-parse', 'HEAD']);
	const slots = await availableSlots(hostMemory, pages.length);
	const gate = syncPhase('prototype', () => appGate(root, pages));
	const info = { commit, pages, slots, ...gate };
	if (options.dryRun) return { ...info, status: 'preview' };
	if (!slots) return { ...info, status: 'blocked', reason: 'Insufficient free RAM' };
	const review = appReview(root, pages, out);
	if (options.verifyOnly)
		return {
			...info,
			...(await activeAppReview.run(review, () => verifyPages(review, commit, options)))
		};
	if (gate.blockers.length)
		return { ...info, status: 'blocked', reason: 'Missing prototype references' };
	const receipt = await runPageBuild(name, pages, slots, options, review);
	return {
		...info,
		proposals: syncPhase('report', () => exportProposals(review)),
		receipt,
		status: 'landing' in receipt && receipt.landing?.status === 'landed' ? 'landed' : 'blocked'
	};
}

export function registerAppBuild(build: Command, hostMemory: MemoryProbe) {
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
			const result = await buildTiming(name, () => appBuild(name, options, out, hostMemory), out);
			console.log(JSON.stringify(result, null, 2));
			if (result.status === 'blocked') process.exitCode = 1;
		});
}
