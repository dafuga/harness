// @harness-uid u_kw7hf3onif
import { execFileSync } from 'node:child_process';
import type { FactoryStepFn } from './factoryBuild.types';
import type { FactoryRunOptions } from './factoryRun.types';
import type { FactoryRunConfig, FactoryRunContext } from './factoryRunRunner.types';
import { readUiStyleCatalog } from './factoryUiStyleCatalog';
import { assertUiStyleTokens } from './factoryUiStyleGuard';

const app = /^packages\/(?:reports|desktop|hub)\/src$/;
const target = /^packages\/(?:reports|desktop|hub)\/src\//;

function stripStyleInputs(input: Record<string, unknown>) {
	for (const key of Object.keys(input))
		if (/^ui[ _-]*style[ _-]*(?:catalog|source)$/i.test(key)) delete input[key];
	return input;
}

function head(root: string) {
	return execFileSync(
		'git',
		['--git-dir=.git', '--no-replace-objects', 'rev-parse', '--verify', 'HEAD^{commit}'],
		{
			cwd: root,
			encoding: 'utf8',
			stdio: 'pipe',
			timeout: 5000,
			env: { PATH: process.env.PATH, GIT_ALLOW_PROTOCOL: '', GIT_NO_LAZY_FETCH: '1' }
		}
	).trim();
}

/** Capture HEAD before the plan stack verifies tracked paths. Only its checked scope authorizes a read. */
export function planStylePin(
	cfg: FactoryRunConfig,
	options: FactoryRunOptions & { applicationRoot?: string }
) {
	if (cfg.mock || cfg.spec.name !== 'UIPlanFactory') return undefined;
	const scope = options.inputs?.applicationScope;
	if (
		!scope ||
		typeof scope !== 'object' ||
		!('appRoot' in scope) ||
		typeof scope.appRoot !== 'string' ||
		!app.test(scope.appRoot)
	)
		return undefined;
	const root = options.applicationRoot ?? cfg.root;
	return { root, commit: head(root) };
}

export function bindRunStyles(
	ctx: FactoryRunContext & { scope?: { scope: { appRoot: string; targetPaths: string[] } } },
	cfg: FactoryRunConfig,
	pin: ReturnType<typeof planStylePin>
) {
	if (cfg.mock || !['UIPlanFactory', 'UIBuildFactory'].includes(cfg.spec.name)) return;
	stripStyleInputs(ctx.bag);
	if (!pin) return;
	const checked = ctx.scope?.scope;
	if (
		!checked ||
		!app.test(checked.appRoot) ||
		!checked.targetPaths.some((path) => target.test(path)) ||
		head(pin.root) !== pin.commit
	)
		throw new Error('Missing verified application scope or changed HEAD.');
	ctx.paid.uiStyleCatalog = readUiStyleCatalog(pin.root, pin.commit);
}

/** Only completed target preparation resolves implicit as well as explicit committed paths. */
function buildStyleSource(root: string, planCommit: string, evidence: Record<string, unknown>) {
	const rows = evidence['prepared-targets'];
	if (!Array.isArray(rows) || !rows.length || rows.some((row) => typeof row?.path !== 'string'))
		throw new Error('Missing prepared UI targets.');
	return { root, planCommit, paths: rows.map((row) => row.path as string) };
}

function admit(raw: unknown, catalog: ReturnType<typeof readUiStyleCatalog>) {
	try {
		if (typeof raw !== 'string') throw new Error('Missing canonical UI code.');
		assertUiStyleTokens(raw, catalog);
	} catch (error) {
		throw Object.assign(new Error(error instanceof Error ? error.message : 'Invalid UI styles.'), {
			code: 'PART_REVIEW_FAILED'
		});
	}
}

/** Independently guard dispatch, even if a host consumer supplies completed steps directly. */
export function buildStyleGate(root: string, commit: string, evidence: Record<string, unknown>) {
	const source = () => buildStyleSource(root, commit, evidence);
	let admitted: string | undefined;
	return {
		source,
		fields(input: Record<string, unknown>) {
			delete input['ui-part-code'];
			const raw = evidence['ui-part-code'];
			if (
				raw !== undefined &&
				raw !== admitted &&
				source().paths.some((path) => target.test(path))
			) {
				admit(raw, readUiStyleCatalog(root, commit));
				if (typeof raw === 'string') admitted = raw;
			}
			return stripStyleInputs(input);
		}
	};
}

export function guardStyleStep(
	ctx: FactoryRunContext,
	source: FactoryRunOptions['uiBuildStyleSource'],
	fn: FactoryStepFn
): FactoryStepFn {
	if (!source || ctx.paid.spec.name !== 'UIBuildFactory') return fn;
	return async (input, deps) => {
		const { root, planCommit, paths } = source();
		if (!paths.some((path) => target.test(path))) return fn(input, deps);
		const catalog = readUiStyleCatalog(root, planCommit);
		ctx.paid.uiStyleCatalog = catalog;
		const result = await fn(input, deps);
		const raw =
			result && typeof result === 'object' && 'ui-part-code' in result && result['ui-part-code'];
		admit(raw, catalog);
		return result;
	};
}
