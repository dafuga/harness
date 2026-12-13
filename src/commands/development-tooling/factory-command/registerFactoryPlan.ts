// @harness-uid u_kw7hf3onif
import { readFileSync, realpathSync } from 'node:fs';
import { join, sep } from 'node:path';
import { renderPlanReviewTable } from './factoryPlanTable';
import { computeApprovalHash, computeJudgeContentHash } from './factoryPlanCoverage';
import type { FactoryPlanReceipt } from './factoryPlan.types';
import { factoryCommandModel } from './registerFactoryRun';
import type { Command } from 'commander';
import type { FactoryPlanCliOptions } from './factoryPlan.types';
import { approveFactoryPlan, runFactoryPlan } from './factoryPlanRunner';

import { domainFactoryGoal, operationPlans } from './domainFactoryInputs';

type PlanOptions = FactoryPlanCliOptions & { render?: boolean };
async function renderExisting(name: string, root: string, options: PlanOptions) {
	if (!options.out || options.approve)
		throw new Error(
			'Use --render with --out pointing to an existing plan directory and without --approve.'
		);
	const outDir = realpathSync(options.out);
	if (!outDir.startsWith(realpathSync(root) + sep))
		throw new Error('Expected a plan inside the repo.');
	const plan = JSON.parse(readFileSync(join(outDir, 'plan.json'), 'utf8')) as FactoryPlanReceipt;
	if (
		plan.name !== name ||
		computeApprovalHash(plan.parts) !== plan.approvalHash ||
		computeJudgeContentHash(plan.parts) !== plan.judgeContentHash
	)
		throw new Error('Plan name or contract hash mismatch.');
	const result = await renderPlanReviewTable({
		root,
		outDir,
		factoryName: name,
		parts: plan.parts,
		coverage: plan.coverage,
		sharedModules: plan.sharedModules
	});
	console.log(options.json ? JSON.stringify(result) : result.tablePngPath);
}
async function runCli(name: string, options: PlanOptions) {
	if (options.render) return renderExisting(name, process.cwd(), options);
	const root = process.cwd();
	const operations = operationPlans(name);
	if (operations.length) {
		if (options.approve) throw new Error('Approve each operation plan separately.');
		const proposals = operations.map((input) => ({
			name: input.factory,
			goal: domainFactoryGoal(input),
			step: input.steps[0]
		}));
		console.log(
			options.json
				? JSON.stringify({ domain: name, proposals }, null, 2)
				: proposals
						.map((op) => op.name + ' — ' + op.step.label + ' (' + op.step.apiRequest + ')')
						.join('\n')
		);
		return;
	}
	if (options.approve) {
		const record = approveFactoryPlan(name, { root, commit: options.approve, outDir: options.out });
		console.log(
			options.json ? JSON.stringify(record, null, 2) : `Approved ${record.path} at ${record.commit}`
		);
		return;
	}
	const receipt = await runFactoryPlan(name, {
		root,
		budgetUsd: options.budgetUsd ? Number(options.budgetUsd) : undefined,
		outDir: options.out,
		mock: options.mock,
		item: options.item,
		maxModel: options.maxModel,
		model: factoryCommandModel(options)
	});
	if (options.json) {
		console.log(JSON.stringify(receipt, null, 2));
		return;
	}
	console.log(
		[
			receipt.tableMarkdown,
			'',
			`Commit: ${receipt.ask.commit}`,
			`Asked (${receipt.ask.notifier}): ${receipt.ask.text}`
		].join('\n')
	);
}

/** Registers `harness plan factory <name>` for planning, asking about and approving plan.json. */
export function registerFactoryPlan(plan: Command): void {
	plan
		.command('factory <name>')
		.description(
			'Plan an approved factory design into parts, contracts and test rows; commit plan.json and ask.'
		)
		.option('--budget-usd <amount>', 'Maximum spend in USD for planning calls.')
		.option('--out <dir>', 'Folder inside the repo for plan.json and the review table picture.')
		.option('--item <id>', 'Tracker item that receives the review question.')
		.option(
			'--render',
			'Render an existing plan under --out without planning, approving or building.'
		)
		.option('--approve <commit>', 'Record approval of plan.json at <commit> in approved.json.')
		.option('--max-model <model>', 'Cap the model ladder.')
		.option('--model <model>', 'Pin a single AI model rung (`model` or `model:effort`).')
		.option('--mock', 'Run offline: a fake model and a fake tracker, zero paid calls.')
		.option('--json', 'Print the complete plan receipt as JSON.')
		.action(async (name: string, options: FactoryPlanCliOptions) => runCli(name, options));
}
