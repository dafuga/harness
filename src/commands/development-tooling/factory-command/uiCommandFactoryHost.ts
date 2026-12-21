import { spawnSync } from 'node:child_process';
import { FAMILY_ALIASES } from './factoryRunAdapterRegistry';
import type { FactoryOutsideAdapter } from './factoryRun.types';
import { hostOutsideAdapter } from './factoryRunAdapters';

// `show-ref --exists` requires Git 2.43+. `for-each-ref` exits 0 with empty output when absent,
// 0 with the ref name when present, and nonzero when the repository cannot be read.
function missingRef(cwd: string, ref: string) {
	const result = spawnSync('git', ['--git-dir=.git', 'for-each-ref', '--format=%(refname)', ref], {
		cwd,
		env: { ...process.env, GIT_ALLOW_PROTOCOL: '', GIT_NO_LAZY_FETCH: '1' },
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'ignore'],
		timeout: 5000
	});
	return result.status === 0 && result.stdout.trim() === '';
}

function freshStart(
	cwd: string,
	inputs: Record<string, unknown>,
	request: Record<string, unknown>
) {
	const { item, branch } = request;
	return (
		typeof item === 'string' &&
		/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(item) &&
		item === inputs.item &&
		typeof branch === 'string' &&
		branch === inputs.from &&
		!branch.startsWith('build/') &&
		missingRef(cwd, 'refs/remotes/origin/build/' + item) &&
		missingRef(cwd, 'refs/heads/build/' + item)
	);
}

export function uiHost(
	outDir: string,
	mode: string,
	inputs: Record<string, unknown>
): FactoryOutsideAdapter {
	const cwd = process.cwd();
	const host = hostOutsideAdapter(cwd, outDir);
	const adapter = inputs['no-publish'] ? localHost(host) : host;
	if (mode !== 'build') return adapter;
	const { item, name: buildName, planPath, planCommit, planSha256, approvedPlan } = inputs;
	const pins = { item, buildName, planPath, planCommit, planSha256, approvedPlan };
	return async (family, action, request) => {
		if (family === 'target' && action === 'prepare') {
			const { targets, plan } = request;
			return adapter(family, action, { targets, plan, ...pins });
		}
		// The validator sends only item and source. Report fresh status without inventing a receipt.
		if (
			inputs.mode === 'create' &&
			family === 'receipt' &&
			action === 'read' &&
			freshStart(cwd, inputs, request)
		)
			return { ok: true, status: 'fresh' };
		return adapter(family, action, request);
	};
}

function localHost(host: FactoryOutsideAdapter): FactoryOutsideAdapter {
	return async (family, action, request) => {
		const [target, operation] = FAMILY_ALIASES[family] ?? [family, action];
		if (
			(target === 'git' && ['push', 'push-branch', 'push-build-branch'].includes(operation)) ||
			(target === 'registry' && operation === 'push')
		) {
			return {
				ok: true,
				pushed: false,
				branch: request.branch,
				ref: request.ref ?? request.branch
			};
		}
		return host(family, action, request);
	};
}
