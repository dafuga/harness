// @harness-uid u_kw7hf3onif
import { randomUUID } from 'node:crypto';
import { ExpectedCliError } from '../../../core/errors';
import { assertOfflineEnvironment, buildRequest } from './buildStages';
import { currentReceipt, saveReceipt } from './mockReceipts';
import { mockStageAdapter } from './mockStageAdapter';
import type { BuildKind, BuildOptions, MockReceipt } from './buildStages.types';

function requireMock(mock: boolean | undefined) {
	if (!mock && process.env.HARNESS_BUILD_MOCK !== '1') {
		throw new ExpectedCliError(
			'Live pipeline adapters are unavailable. Use --mock for an offline build.'
		);
	}
	assertOfflineEnvironment(process.env);
}

export function startBuild(kind: BuildKind, name: string, options: BuildOptions) {
	const item = options.from ?? 'mock-' + randomUUID();
	const request = buildRequest(kind, name, options, item);
	if (options.dryRun)
		return {
			...request,
			mode: 'dry-run',
			estimatedUsd: { feature: [9, 13], page: [5, 5], component: [2, 3] }[kind]
		};
	requireMock(options.mock);
	const receipt: MockReceipt = { ...request, mode: 'MOCK', status: 'running', observations: [] };
	saveReceipt(receipt, 0);
	return advance(receipt, 0, false);
}

export function manageBuild(action: string, item: string, mock?: boolean, approval?: string) {
	requireMock(mock);
	const { receipt, version } = currentReceipt(item);
	if (action === 'status' || ['cancelled', 'complete', 'blocked'].includes(receipt.status))
		return receipt;
	if (action === 'cancel') {
		receipt.status = 'cancelled';
		saveReceipt(receipt, version + 1);
		return receipt;
	}
	if (approval && receipt.status !== 'review')
		throw new ExpectedCliError('No design is awaiting mock review.');
	return advance(receipt, version, approval === item);
}

function advance(receipt: MockReceipt, version: number, approved: boolean) {
	const adapter = mockStageAdapter(process.env.HARNESS_BUILD_MOCK_SCENARIO ?? 'success');
	for (const stage of receipt.stages.slice(receipt.observations.length)) {
		if (stage === 'review' && !approved) {
			if (receipt.status !== 'review') {
				receipt.status = 'review';
				saveReceipt(receipt, ++version);
			}
			break;
		}
		const observation = adapter.run(stage, receipt);
		receipt.observations.push(observation);
		receipt.status = observation.result === 'fail' ? 'blocked' : 'running';
		if (receipt.status === 'running' && receipt.observations.length === receipt.stages.length)
			receipt.status = 'complete';
		saveReceipt(receipt, ++version);
		if (receipt.status === 'blocked') break;
	}
	return receipt;
}
