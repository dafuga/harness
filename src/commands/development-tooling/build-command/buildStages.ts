// @harness-uid u_kw7hf3onif
import { ExpectedCliError } from '../../../core/errors';
import type { BuildKind, BuildOptions, BuildStage, BuildRequest } from './buildStages.types';

export function stagePlan(kind: BuildKind, video = false): BuildStage[] {
	const stages: BuildStage[] = [
		'inventory',
		'design',
		'review',
		'contracts',
		'check-data',
		'code',
		'tester'
	];
	if (kind === 'feature') stages.push('e2e');
	if (kind === 'feature' || video) stages.push('video');
	return stages;
}

export function buildRequest(
	kind: BuildKind,
	name: string,
	options: BuildOptions,
	item: string
): BuildRequest {
	const goal = options.goal?.trim();
	if (!name.trim() || (!goal && !options.from))
		throw new ExpectedCliError('Provide a name and --goal or --from.');
	const budgetUsd = Number(options.budgetUsd ?? (kind === 'feature' ? 12 : 5));
	if (!Number.isFinite(budgetUsd) || budgetUsd <= 0)
		throw new ExpectedCliError('Budget must be a positive finite number.');
	return {
		kind,
		name,
		goal: goal ?? `Tracker request for ${item}`,
		item,
		budgetUsd,
		designTier: options.designTier,
		stages: stagePlan(kind, options.video)
	};
}

export function assertOfflineEnvironment(env: Record<string, string | undefined>) {
	const destinations = [
		'HARNESS_HUB_ORIGIN',
		'HARNESS_TRACKER_URL',
		'TRACKER_URL',
		'PROJECT_REPORTS_R2_BUCKET',
		'PROJECT_REPORTS_R2_ENDPOINT'
	];
	if (env.NODE_ENV === 'production' || destinations.some((key) => env[key])) {
		throw new ExpectedCliError(
			'MOCK requires an isolated environment without live tracker, Hub or evidence destinations.'
		);
	}
}

export function buildEstimate(kind: BuildKind) {
	return { component: [2, 3], page: [5, 5], feature: [9, 13] }[kind];
}
