// @harness-uid u_o7oheif734
// @harness-uid u_7vekt3df01
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, normalize, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FactorySpec } from '../../../../packages/factory-runtime/src';
import { ExpectedCliError } from '../../../core/errors';
import { hostOutsideAdapter } from '../../development-tooling/factory-command/factoryRunAdapters';
import type {
	FactoryOutsideAdapter,
	FactoryRunReceipt
} from '../../development-tooling/factory-command/factoryRun.types';
import { runFactory } from '../../development-tooling/factory-command/factoryRunRunner';
import type { FactoryDesignOptions, FactoryDesignReceipt } from './factoryDesign.types';
import { validateFactoryName } from './factoryDesignBrief';
import { assertMockFactoryDesignSafe } from './factoryDesignMock';

const HARNESS_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');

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
		['commit', '-m', String(req.message ?? 'feat: design factory'), '--', ...files],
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

function buildAskResult(args: {
	name: string;
	ctx: { mock: boolean; item: string };
	files: string[];
	options: FactoryDesignOptions;
	receipt: FactoryRunReceipt;
}) {
	const { name, ctx, files, options, receipt } = args;
	const committed = receipt.steps.some(
		(s) => s.stepId === 'commit-design' && s.status === 'passed'
	);
	return {
		item: ctx.item,
		commit: committed ? 'HEAD' : 'mock',
		files,
		notifier: ctx.mock ? ('fake' as const) : ('tracker' as const),
		text: `DesignFactory completed for ${name}`,
		sent: options.notifier?.sent ?? []
	};
}

function buildDesignReceipt(
	name: string,
	ctx: { targetRoot: string; designDir: string; mock: boolean; item: string },
	options: FactoryDesignOptions,
	receipt: FactoryRunReceipt
): FactoryDesignReceipt {
	const factoryAbs = join(ctx.designDir, 'factory.json');
	const sheetAbs = join(ctx.designDir, 'sheet.png');
	const rawJson = existsSync(factoryAbs) ? readFileSync(factoryAbs, 'utf8') : '{}';
	const sheetRel = existsSync(sheetAbs) ? relative(ctx.targetRoot, sheetAbs) : null;
	const factoryRel = relative(ctx.targetRoot, factoryAbs);
	const files = sheetRel ? [factoryRel, sheetRel] : [factoryRel];
	return {
		mode: ctx.mock ? 'MOCK' : 'LIVE',
		name,
		model: options.model ?? options.maxModel ?? 'muse-ember-1.1',
		effort: 'medium',
		factoryPath: factoryRel,
		blob: createHash('sha256').update(rawJson).digest('hex'),
		costUsd: receipt.costUsd,
		paidCalls: receipt.paidCalls,
		modelCalls: [],
		selfFixRounds: 0,
		selfCheck: { valid: true, issues: [], spec: JSON.parse(rawJson) as FactorySpec },
		diagramPaths: { line: '', states: '', flows: '', data: '' },
		sheetHtmlPath: relative(ctx.targetRoot, join(ctx.designDir, 'sheet.html')),
		sheetPngPaths: { desktop: sheetRel, phone: sheetRel },
		sheet: { path: sheetRel, width: 390, scrollWidth: 390 },
		ask: buildAskResult({ name, ctx, files, options, receipt })
	};
}

/** Check whether legacy `design factory` fallback is requested via CLI flag or env var. */
export function isLegacyDesignFactory(
	legacyFlag?: boolean,
	env: Record<string, string | undefined> = process.env
): boolean {
	return (
		legacyFlag === true ||
		env.HARNESS_LEGACY_COMMANDS === '1' ||
		env.HARNESS_LEGACY_DESIGN_FACTORY === '1'
	);
}

function buildRunInputs(name: string, item: string, options: FactoryDesignOptions) {
	const entries: Array<[string, unknown]> = [
		['name', name],
		['trackerItem', item],
		['goal', options.goal],
		['spec', options.specPath],
		['from', options.from]
	];
	return Object.fromEntries(entries.filter(([, v]) => v !== undefined && v !== ''));
}

/** Run `harness design factory <Name>` through the built `DesignFactory` line. */
export async function runDesignViaFactory(
	name: string,
	options: FactoryDesignOptions = {}
): Promise<FactoryDesignReceipt> {
	const ctx = validateDesignInputs(name, options);
	const tmpRunDir = mkdtempSync(join(tmpdir(), `harness-design-factory-${name}-`));
	try {
		const receipt = await runFactory('DesignFactory', {
			root: HARNESS_ROOT,
			outDir: tmpRunDir,
			mock: ctx.mock,
			model: options.model,
			maxModel: options.maxModel,
			budgetUsd: ctx.budgetUsd,
			env: ctx.env,
			inputs: buildRunInputs(name, ctx.item, options),
			outsideAdapter: designOutsideAdapter(ctx.targetRoot, ctx.designDir, tmpRunDir, options)
		});
		if (receipt.status !== 'passed') {
			const failed = receipt.steps.find((s) => s.status === 'failed');
			const where = failed?.stepId ?? receipt.stoppedAt ?? 'unknown';
			throw new ExpectedCliError(
				`DesignFactory failed at ${where}: ${failed?.error ?? 'run failed'}`
			);
		}
		return buildDesignReceipt(name, ctx, options, receipt);
	} finally {
		rmSync(tmpRunDir, { recursive: true, force: true });
	}
}
