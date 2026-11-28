// @harness-uid u_rmurdehorf
import { ExpectedCliError } from '../../../core/development-tooling/errors';
import { createHash } from 'node:crypto';
import type { ComponentManifest } from '../../../core/development-tooling/unitTypes';
import type {
	ModuleTask,
	ModuleTaskInput,
	TaskFeature
} from '../../../repositories/agents-providers/ModuleTaskRepository.types';
import { stableJson } from '../../../utils/development-tooling/stableJson';
import { difficultyForFiles } from '../module-task-analytics-service/modelRunRecord';
export function queuedTask(
	input: ModuleTaskInput,
	feature: TaskFeature,
	unit: ComponentManifest,
	sourceCommit: string
): ModuleTask {
	const { verificationOnly, ...definition } = input;
	const tests = input.verificationFiles ?? [];
	if (verificationOnly && (!tests.length || !input.check))
		throw new ExpectedCliError(
			'Verification-only tasks require verificationFiles and a declared check.'
		);
	const files = [...new Set(verificationOnly ? tests : [...unit.owns.source, ...tests])];
	return {
		...definition,
		estimatedDifficulty: input.estimatedDifficulty ?? difficultyForFiles(files.length),
		feature,
		module: {
			id: unit.id,
			goal: input.moduleGoal ?? unit.responsibility,
			files
		},
		sourceCommit,
		contractHash: createHash('sha256').update(stableJson(input.wantedContract)).digest('hex'),
		status: 'queued',
		createdAt: new Date().toISOString(),
		attempts: [],
		reviews: [],
		claimHistory: []
	};
}
