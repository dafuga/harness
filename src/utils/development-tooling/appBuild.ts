// @harness-uid u_g3e6irgwh7
import type { Command } from 'commander';
import {
	appSlots,
	pageJobs,
	activeAppReview,
	appReview,
	collectProposal,
	exportProposals
} from './appBuildWorker';
import { buildTiming, phase, syncPhase, timingDirectory } from './buildTiming';

import { readReference } from '../../../scripts/shared-checks/checkUnitReferences';
import { runSelection } from '../../../scripts/shared-checks/checkUnitRun';
import { checkGit } from '../../../scripts/shared-checks/checkGit';
import { runUiCommand } from '../../commands/development-tooling/factory-command/uiCommandFactory';

export function appGate(root: string, pages: string[], reference = readReference) {
	const blockers: string[] = [];
	for (const job of pageJobs(root, pages)) {
		try {
			reference(root, job.shot!);
		} catch (error) {
			blockers.push(job.id + ' ' + String(error));
		}
	}
	return blockers;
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
	const slots = Math.min(appSlots(), pages.length);
	const blockers = syncPhase('prototype', () => appGate(root, pages));
	const info = { commit, pages, slots, blockers };
	if (options.dryRun) return { ...info, status: 'preview' };
	if (!slots) return { ...info, status: 'blocked', reason: 'Insufficient free RAM' };
	if (blockers.length)
		return { ...info, status: 'blocked', reason: 'Missing approved prototype crops' };
	const review = appReview(root, pages, out);
	if (options.verifyOnly) {
		const result = await phase('capture', () =>
			runSelection(root, { commit, pages, share: options.share, design: true, pageSlots: slots })
		);
		const seen = new Set<string>();
		const checks = result.rows.map((row) => {
			if (seen.has(row.id) || !review.shots.has(row.id)) return false;
			seen.add(row.id);
			return collectProposal(review, row) || (!row.error && row.designPassed && row.buildPassed);
		});
		const verified = !result.error && seen.size === review.shots.size && checks.every(Boolean);
		return {
			...info,
			status: verified ? 'verified' : 'blocked',
			proposals: exportProposals(review),
			result
		};
	}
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
		proposals: exportProposals(review),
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
