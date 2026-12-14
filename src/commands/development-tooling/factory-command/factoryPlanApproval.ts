// @harness-uid u_kw7hf3onif
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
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
import type { FactoryPlanReceipt } from './factoryPlan.types';
import { computeApprovalHash } from './factoryPlanCoverage';
import { wiring } from './uiWiringPlanSchema';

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
export function commitAndAskFactoryPlan(
	receipt: FactoryPlanReceipt,
	options: { root: string; outDir?: string; item?: string; notifier: AskNotifier }
) {
	const target = planTarget(receipt.name, options.root, options.outDir);
	const files = [target.path];
	if (receipt.tablePngPath) files.push(join(target.path, '..', 'plan-table.png'));
	if (receipt.phonePngPath) files.push(join(target.path, '..', 'plan-table.phone.png'));
	return commitAndAsk({
		root: options.root,
		files,
		message: `chore: plan factory ${receipt.name} for review`,
		question: `${receipt.review.question} Plan factory ${receipt.name}: ${target.path}. Approve with \`harness plan factory ${receipt.name} --approve <commit>\`.`,
		item: options.item,
		notifier: options.notifier
	});
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
	return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isLegacyPlannedPart(value: unknown): boolean {
	if (!isPlainObject(value)) return false;
	return Array.isArray(value.dependsOn) && Array.isArray(value.designRowsCovered);
}

function resolvePlanApprovalHash(rawBytes: Buffer, parsed: unknown, path: string): string {
	if (!isPlainObject(parsed)) {
		throw new ExpectedCliError(`malformed-plan: ${path} must be a JSON object.`);
	}
	const hasUiMarkers =
		'uiWiring' in parsed || 'schemaVersion' in parsed || 'sections' in parsed || 'shared' in parsed;
	const hasFactoryMarkers =
		'approvalHash' in parsed ||
		'judgeContentHash' in parsed ||
		'coverage' in parsed ||
		(Array.isArray(parsed.parts) && parsed.parts.some((p) => isPlainObject(p)));
	if (hasUiMarkers && hasFactoryMarkers) {
		throw new ExpectedCliError(`malformed-plan: ${path} mixes factory-plan and UI-plan fields.`);
	}
	if (hasUiMarkers) {
		const validParts =
			Array.isArray(parsed.parts) &&
			parsed.parts.length > 0 &&
			parsed.parts.every((p) => typeof p === 'string' && p.trim().length > 0);
		const validUiEnvelope =
			parsed.schemaVersion === 1 &&
			typeof parsed.name === 'string' &&
			parsed.name.trim().length > 0 &&
			(parsed.kind === 'page' || parsed.kind === 'component') &&
			validParts &&
			Array.isArray(parsed.sections) &&
			Array.isArray(parsed.shared) &&
			'uiWiring' in parsed;
		if (!validUiEnvelope) {
			throw new ExpectedCliError(`malformed-ui-plan: ${path} is missing required canonical UI plan fields.`);
		}
		const checked = wiring.safeParse(parsed.uiWiring);
		if (!checked.success) {
			throw new ExpectedCliError(
				`malformed-ui-plan: ${path} failed canonical uiWiring validation (${checked.error.issues[0]?.message ?? 'invalid'}).`
			);
		}
		return createHash('sha256').update(rawBytes).digest('hex');
	}
	if (
		!Array.isArray(parsed.parts) ||
		parsed.parts.length === 0 ||
		!parsed.parts.every((p) => isLegacyPlannedPart(p))
	) {
		throw new ExpectedCliError(`malformed-plan: ${path} has missing, empty, or non-factory parts.`);
	}
	return computeApprovalHash((parsed as unknown as FactoryPlanReceipt).parts);
}

/** Record Daniel's approval of plan.json at a commit, with the plan row hash, in approved.json. */
export function approveFactoryPlan(
	name: string,
	options: { root: string; commit: string; outDir?: string }
) {
	const root = resolve(options.root);
	const target = planTarget(name, root, options.outDir);
	let rawBytes: Buffer;
	try {
		rawBytes = execFileSync('git', ['show', `${options.commit}:${target.path}`], {
			cwd: root,
			maxBuffer: 32 * 1024 * 1024,
			stdio: ['ignore', 'pipe', 'ignore']
		});
	} catch {
		throw new ExpectedCliError(`commit not found: ${options.commit} does not hold ${target.path}.`);
	}
	let parsed: unknown;
	try {
		parsed = JSON.parse(rawBytes.toString('utf8'));
	} catch {
		throw new ExpectedCliError(`malformed-plan: ${target.path} at ${options.commit} is not valid JSON.`);
	}
	const planHash = resolvePlanApprovalHash(rawBytes, parsed, target.path);
	return recordApproval(target, options.commit, { planHash });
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
	const rawBytes = readFileSync(join(target.root, target.path));
	let parsed: unknown;
	try {
		parsed = JSON.parse(rawBytes.toString('utf8'));
	} catch {
		throw new ExpectedCliError(`malformed-plan: ${target.path} is not valid JSON.`);
	}
	const planHash = resolvePlanApprovalHash(rawBytes, parsed, target.path);
	if (record.planHash !== planHash) {
		throw new ExpectedCliError(
			`changed-since-approval: ${target.path} rows differ from the approved plan hash.`
		);
	}
	return parsed as FactoryPlanReceipt;
}
