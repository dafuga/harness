// @harness-uid u_o7oheif734
// @harness-uid u_7vekt3df01
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, normalize, relative, resolve } from 'node:path';
import { builtinFactoryRoot } from '../../development-tooling/factory-command/factoryRunLoad';
import type { FactorySpec } from '../../../../packages/factory-runtime/src';
import { ExpectedCliError } from '../../../core/errors';
import { hostOutsideAdapter } from '../../development-tooling/factory-command/factoryRunAdapters';
import type { FactoryOutsideAdapter } from '../../development-tooling/factory-command/factoryRun.types';
import { runFactory } from '../../development-tooling/factory-command/factoryRunRunner';
import type { FactoryDesignOptions, FactoryDesignReceipt } from './factoryDesign.types';
import { readFactoryBrief, validateFactoryName } from './factoryDesignBrief';
import { buildDesignReceipt } from './factoryDesignReview';
import { buildMockFactorySpec, assertMockFactoryDesignSafe } from './factoryDesignMock';

const HARNESS_ROOT = builtinFactoryRoot();

function insideDir(baseDir: string, rawPath: unknown): string {
	const rel = normalize(String(rawPath ?? ''));
	if (!rel || isAbsolute(rel) || rel.startsWith('..')) {
		throw new ExpectedCliError(`write path ${String(rawPath)} leaves the design folder`);
	}
	return join(baseDir, rel);
}

function encodeFilePayload(content: unknown, encoding: unknown): string | Buffer {
	if (typeof content !== 'string') return JSON.stringify(content, null, 2);
	if (encoding === 'base64' || encoding === 'binary') return Buffer.from(content, 'base64');
	return content;
}

function writeDesignFile(designDir: string, req: Record<string, unknown>) {
	const target = insideDir(designDir, req.path);
	mkdirSync(dirname(target), { recursive: true });
	writeFileSync(target, encodeFilePayload(req.content, req.encoding));
	return { ok: true, path: target };
}

function commitDesignFiles(root: string, designDir: string, req: Record<string, unknown>) {
	const paths = Array.isArray(req.paths) ? req.paths : ['factory.json', 'sheet.png'];
	const files = paths.map((p) => relative(root, insideDir(designDir, p)));
	execFileSync('git', ['add', '--', ...files], { cwd: root, encoding: 'utf8' });
	execFileSync(
		'git',
		['commit', '-m', 'chore: ' + String(req.message ?? 'design factory'), '--', ...files],
		{
			cwd: root,
			encoding: 'utf8'
		}
	);
	const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
	return { commit };
}

async function handleTrackerNotifier(
	action: string,
	req: Record<string, unknown>,
	options: FactoryDesignOptions
) {
	const item = String(req.item ?? options.item ?? '');
	if (action === 'read-item') return { content: `${item}: factory design` };
	const text = String(req.body ?? req.text ?? '');
	await options.notifier?.alert(item, text);
	return { ok: true, item };
}

function designOutsideAdapter(
	targetRoot: string,
	designDir: string,
	tmpRunDir: string,
	options: FactoryDesignOptions
): FactoryOutsideAdapter {
	const base = hostOutsideAdapter(targetRoot, tmpRunDir);
	return async (family, action, req) => {
		if (family === 'fs' && action.startsWith('read')) {
			return { content: readFileSync(resolve(targetRoot, String(req.path)), 'utf8') };
		}
		if (family === 'fs') return writeDesignFile(designDir, req);
		if (family === 'git' && action === 'commit')
			return commitDesignFiles(targetRoot, designDir, req);
		if (family === 'tracker' && options.notifier)
			return handleTrackerNotifier(action, req, options);
		return base(family, action, req);
	};
}

function requirePositiveBudget(raw: number | undefined): number {
	const budgetUsd = raw ?? 2;
	if (!Number.isFinite(budgetUsd) || budgetUsd <= 0) {
		throw new ExpectedCliError('Factory design budget must be positive.');
	}
	return budgetUsd;
}

function validateDesignInputs(name: string, options: FactoryDesignOptions) {
	validateFactoryName(name);
	const budgetUsd = requirePositiveBudget(options.budgetUsd);
	const env = options.env ?? process.env;
	const mock = options.mock === true || env.HARNESS_BUILD_MOCK === '1';
	if (mock) assertMockFactoryDesignSafe(options);
	const item = (options.item ?? '').trim();
	if (!item)
		throw new ExpectedCliError('no item: pass --item <tracker id> for the review question.');
	const targetRoot = resolve(options.root ?? process.cwd());
	const designDir = resolve(targetRoot, options.outDir ?? join('designs', 'factories', name));
	return { budgetUsd, env, mock, item, targetRoot, designDir };
}

function buildRunInputs(
	name: string,
	ctx: ReturnType<typeof validateDesignInputs>,
	options: FactoryDesignOptions
) {
	const entries: Array<[string, unknown]> = [
		['name', name],
		['trackerItem', ctx.item],
		['goal', options.goal],
		['spec', options.specPath],
		['from', options.from]
	];
	const inputs = Object.fromEntries(entries.filter(([, v]) => v !== undefined && v !== ''));
	if (!ctx.mock) return { inputs };
	if (options.specPath) inputs.goal = readFactoryBrief(ctx.targetRoot, options);
	const draft = buildMockFactorySpec(
		ctx.targetRoot,
		name,
		String(inputs.goal ?? '').split('\n')[0]
	);
	return { inputs, fixture: { 'draw-factory': { reply: { 'factory.json': draft } } } };
}

/** Run `harness design factory <Name>` through the built `DesignFactory` line. */
export async function runDesignViaFactory(
	name: string,
	options: FactoryDesignOptions = {}
): Promise<FactoryDesignReceipt> {
	const ctx = validateDesignInputs(name, options);
	const tmpRunDir = mkdtempSync(join(tmpdir(), `harness-design-factory-${name}-`));
	try {
		const outputs: { spec?: FactorySpec; commit?: string } = {};
		const caller = options.modelCaller;
		const receipt = await runFactory('DesignFactory', {
			modelCaller: caller
				? async (request) => {
						const response = await caller({
							...request,
							role: request.stepId === 'draw-factory' ? 'draw' : 'self-fix'
						});
						const key = request.model.startsWith('claude-') ? 'field0' : 'factory.json';
						return { ...response, data: { [key]: response.data } };
					}
				: undefined,
			root: HARNESS_ROOT,
			outDir: tmpRunDir,
			mock: ctx.mock,
			model: options.model,
			maxModel: options.maxModel,
			budgetUsd: ctx.budgetUsd,
			env: ctx.env,
			...buildRunInputs(name, ctx, options),
			onStepOutput: (_, values) => {
				if (values['factory.json']) outputs.spec = values['factory.json'] as FactorySpec;
				if (typeof values.commit === 'string') outputs.commit = values.commit;
			},
			outsideAdapter: designOutsideAdapter(ctx.targetRoot, ctx.designDir, tmpRunDir, options)
		});
		if (receipt.status !== 'passed') {
			const failed = receipt.steps.find((s) => s.status === 'failed');
			const where = failed?.stepId ?? receipt.stoppedAt ?? 'unknown';
			throw new ExpectedCliError(
				`DesignFactory failed at ${where}: ${failed?.error ?? 'run failed'}`
			);
		}
		return buildDesignReceipt(name, ctx, options, { receipt, ...outputs });
	} finally {
		rmSync(tmpRunDir, { recursive: true, force: true });
	}
}
