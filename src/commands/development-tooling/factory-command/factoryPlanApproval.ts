// @harness-uid u_kw7hf3onif
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { validateFactorySpec, type FactorySpec } from '../../../../packages/factory-runtime/src';
import { ExpectedCliError } from '../../../core/errors';
import { commitAndAsk } from '../../../services/planning-collaboration/factory-review-service/commitAndAsk';
import type { AskNotifier } from '../../../services/planning-collaboration/factory-review-service/commitAndAsk.types';
import {
	checkApproval,
	recordApproval
} from '../../../services/planning-collaboration/factory-review-service/recordApproval';
import type { ApprovalTarget } from '../../../services/planning-collaboration/factory-review-service/recordApproval.types';
import type { FactoryPlanApprover, FactoryPlanReceipt } from './factoryPlan.types';
import { computeApprovalHash } from './factoryPlanCoverage';

/** Default folder of plan.json, plan-table.png and the plan's approved.json. */
export function factoryPlanDir(name: string): string {
	return join('output', 'build-plans', 'factories', name);
}

function requireCurrent(target: ApprovalTarget, what: string, approveHint: string) {
	const status = checkApproval(target);
	if (status.state === 'missing') {
		throw new ExpectedCliError(`not-approved: ${target.path} has no approval. ${approveHint}`);
	}
	if (status.state === 'stale') {
		throw new ExpectedCliError(
			`changed-since-approval: ${target.path} changed after ${what} was approved at ${status.record?.commit}.`
		);
	}
	return status.record!;
}

/** Step 1: read factory.json only while designs/factories/<Name>/approved.json pins its bytes. */
export function readApprovedFactoryDesign(
	root: string,
	name: string
): { designPath: string; spec: FactorySpec } {
	const designPath = `designs/factories/${name}/factory.json`;
	if (!existsSync(join(root, designPath))) {
		throw new ExpectedCliError(`Missing factory design: ${designPath}`);
	}
	const target = {
		root,
		path: designPath,
		approvalPath: `designs/factories/${name}/approved.json`
	};
	requireCurrent(target, 'the design', `Run harness design factory ${name} --approve <commit>.`);
	const validated = validateFactorySpec(JSON.parse(readFileSync(join(root, designPath), 'utf8')));
	if (!validated.valid || !validated.spec) {
		throw new ExpectedCliError(
			`Invalid factory design ${designPath}: ${validated.errors.join('; ')}`
		);
	}
	return { designPath, spec: validated.spec };
}

function planTarget(name: string, root: string, outDir?: string): ApprovalTarget {
	const dir = relative(root, resolve(root, outDir ?? factoryPlanDir(name)));
	if (dir.startsWith('..') || isAbsolute(dir)) {
		throw new ExpectedCliError(
			`out-outside-repo: --out must be inside ${root} to commit the plan.`
		);
	}
	return { root, path: join(dir, 'plan.json'), approvalPath: join(dir, 'approved.json') };
}

/** Step 6: commit plan.json (+ desktop and phone sheet pictures) only and ask Chief of Staff about that commit. */
export async function commitAndAskFactoryPlan(
	receipt: FactoryPlanReceipt,
	options: {
		root: string;
		outDir?: string;
		item?: string;
		notifier: AskNotifier;
		approver?: FactoryPlanApprover;
	}
) {
	const target = planTarget(receipt.name, options.root, options.outDir);
	const files = [target.path];
	if (receipt.tablePngPath) files.push(join(target.path, '..', 'plan-table.png'));
	if (receipt.phonePngPath) files.push(join(target.path, '..', 'plan-table.phone.png'));
	const coordinator = options.approver === 'coordinator';
	const asked = await commitAndAsk({
		root: options.root,
		files,
		message: `chore: plan factory ${receipt.name} for review`,
		question: coordinator
			? `Plan factory ${receipt.name} approved by coordinator after the plan self-check (design unchanged, coverage complete, ${receipt.parts.length} parts): ${target.path}.`
			: `${receipt.review.question} Plan factory ${receipt.name}: ${target.path}. Approve with \`harness plan factory ${receipt.name} --approve <commit>\`.`,
		item: options.item,
		notifier: options.notifier
	});
	if (!coordinator) return asked;
	const approved = approveFactoryPlan(receipt.name, {
		root: options.root,
		commit: asked.commit,
		outDir: options.outDir
	});
	return { ...asked, approved };
}

/** Record Daniel's approval of plan.json at a commit, with the plan row hash, in approved.json. */
export function approveFactoryPlan(
	name: string,
	options: { root: string; commit: string; outDir?: string }
) {
	const root = resolve(options.root);
	const target = planTarget(name, root, options.outDir);
	let plan: FactoryPlanReceipt;
	try {
		const bytes = execFileSync('git', ['show', `${options.commit}:${target.path}`], {
			cwd: root,
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'ignore']
		});
		plan = JSON.parse(bytes) as FactoryPlanReceipt;
	} catch {
		throw new ExpectedCliError(`commit not found: ${options.commit} does not hold ${target.path}.`);
	}
	return recordApproval(target, options.commit, { planHash: computeApprovalHash(plan.parts) });
}

/** The plan build may start from: refuses no-plan, not-approved and changed-since-approval. */
export function readApprovedFactoryPlan(name: string, root: string, outDir?: string) {
	const target = planTarget(name, resolve(root), outDir);
	if (!existsSync(join(target.root, target.path))) {
		throw new ExpectedCliError(
			`no-plan: ${target.path} is missing. Run harness plan factory ${name}.`
		);
	}
	const record = requireCurrent(
		target,
		'the plan',
		`Run harness plan factory ${name} --approve <commit>.`
	);
	const plan = JSON.parse(
		readFileSync(join(target.root, target.path), 'utf8')
	) as FactoryPlanReceipt;
	if (record.planHash !== computeApprovalHash(plan.parts)) {
		throw new ExpectedCliError(
			`changed-since-approval: ${target.path} rows differ from the approved plan hash.`
		);
	}
	return plan;
}
