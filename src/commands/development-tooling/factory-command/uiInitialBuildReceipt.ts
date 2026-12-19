import { writeBuildReceipt } from './factoryBuildReceipt';
import { hasLocalBuildBranch } from './factoryRunEffects';
import { prepareUiTargets } from './factoryRunUiTargets';

const INITIAL_BUILD_MODES = new Set([
	'create',
	'fresh',
	'build',
	'new',
	'initial',
	'fresh_build',
	'new_build'
]);

function normalizeBuildMode(value: unknown) {
	return typeof value === 'string'
		? value
				.toLowerCase()
				.trim()
				.replace(/[\s-]+/g, '_')
		: '';
}

function hasPlanPin(inputs: Record<string, unknown>) {
	return (
		inputs.planCommit !== undefined ||
		inputs.planPath !== undefined ||
		inputs.planSha256 !== undefined ||
		inputs.approvedPlan !== undefined
	);
}

function parseBuildConcurrency(value: unknown) {
	const concurrency = Number(value ?? 1);
	if (Number.isInteger(concurrency) && concurrency >= 1 && concurrency <= 128) return concurrency;
	throw Object.assign(new Error('Invalid build concurrency.'), { code: 'INVALID_BUILD_REQUEST' });
}

/**
 * Create the initial live `refs/heads/build/<item>` branch with `build.json` before `UIBuildFactory` runs.
 * Shared by local `build ui` and remote `--build-host` execution (never overwrites or deletes an existing branch).
 */
export async function ensureInitialLiveBuildReceipt(
	projectRoot: string,
	buildName: string,
	inputs: Record<string, unknown>
): Promise<void> {
	if (!hasPlanPin(inputs)) return;
	const buildMode = normalizeBuildMode(inputs.mode);
	if (!INITIAL_BUILD_MODES.has(buildMode)) return;
	const item = typeof inputs.item === 'string' ? inputs.item : '';
	if (item && hasLocalBuildBranch(projectRoot, item)) return;
	const branch = 'build/' + item;
	const target = typeof inputs.target === 'string' ? inputs.target : '';
	const concurrency = parseBuildConcurrency(inputs.concurrency);
	const pin = {
		item,
		buildName,
		planPath: inputs.planPath,
		planSha256: inputs.planSha256,
		planCommit: inputs.planCommit,
		approvedPlan: inputs.approvedPlan
	};
	prepareUiTargets(projectRoot, {
		...pin,
		targets: [target],
		plan: { item, name: buildName, branch, from: inputs.from, target, parts: inputs.parts }
	});
	const receipt = {
		item,
		branch,
		requestedBranch: branch,
		name: buildName,
		file: 'build.json',
		status: 'initial',
		mock: false,
		from: inputs.from,
		target,
		mode: buildMode,
		parts: inputs.parts,
		concurrency,
		resumable: true
	};
	await writeBuildReceipt(projectRoot, { ...pin, branch, receipt });
}
