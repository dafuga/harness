// @harness-uid u_h2cj5iwl23
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { ModuleTaskService } from '../../src/services/agents-providers/ModuleTaskService';
import type {
	ModuleTask,
	ModuleTaskInput
} from '../../src/repositories/agents-providers/ModuleTaskRepository.types';
import { redactSecrets } from '../../src/utils/agents-providers/redactSecrets';
import { ContractAssertionFailure } from './contractAssertionCases';
import { compactPool } from './compactPool';
import { appendEvent } from './pipelineArtifacts';
import type { CompactBuildOptions, ContractCheckReview } from './pipeline.types';

export function sonnetBuildFallback(
	options: CompactBuildOptions,
	service: ModuleTaskService,
	revision: string
) {
	const launch = compactPool({ ...options, parallel: options.fastReplay ? 16 : 10 }, true);
	return {
		close: launch.close,
		async run(
			task: ModuleTask,
			input: ModuleTaskInput,
			reason: string,
			review?: ContractCheckReview
		) {
			options.signal.throwIfAborted();
			const revised = await reviseContract(options, task, reason, review);
			const draft = revised ?? input;
			const id = draft.id + '.sonnet';
			const { tasks } = await service.addBatch(
				[{ ...draft, id, model: 'claude-sonnet-5-5', intelligence: 'medium' }],
				revision
			);
			appendEvent(options.out, {
				event: 'sonnet-build-admitted',
				unit: task.module.id,
				task: id,
				atMs: Date.now()
			});
			let status: string;
			let detail = '';
			try {
				status = await launch(tasks[0], reason);
				if (status !== 'review') detail = await failureReason(service, id, status);
			} catch (error) {
				status = 'failed';
				detail = message(error);
			}
			if (status !== 'review') await notifySonnetFailure(options, task.module.id, detail);
			return status;
		}
	};
}

async function reviseContract(
	options: CompactBuildOptions,
	task: ModuleTask,
	reason: string,
	review?: ContractCheckReview
) {
	const prefix = 'Pinned assertion mismatch: ';
	if (!review || !reason.startsWith(prefix)) return;
	try {
		return await review(reason.slice(prefix.length));
	} catch (error) {
		appendEvent(options.out, {
			event: 'contract-fix-error',
			unit: task.module.id,
			message: message(error)
		});
	}
}

export async function failureReason(service: ModuleTaskService, id: string, status: string) {
	return message(
		(await service.show(id)).task.result?.error ?? 'Worker ended with status ' + status
	);
}

export function haikuFailure(error: unknown): string {
	return (
		(error instanceof ContractAssertionFailure ? 'Pinned assertion mismatch: ' : '') +
		message(error)
	);
}

async function notifySonnetFailure(options: CompactBuildOptions, unit: string, reason: string) {
	const summary = 'Sonnet build failed for ' + unit + ' — ' + reason;
	appendEvent(options.out, { event: 'sonnet-build-failed', unit, reason, atMs: Date.now() });
	const outcomes = await Promise.allSettled(
		['note', 'alert'].map(async (action) => {
			await promisify(execFile)('tracker', [action, options.item, summary], {
				cwd: options.root,
				timeout: 10_000
			});
		})
	);
	outcomes.forEach((outcome, i) => {
		if (outcome.status === 'rejected')
			appendEvent(options.out, {
				event: 'sonnet-notification-error',
				unit,
				action: i === 0 ? 'note' : 'alert',
				reason
			});
	});
}

function message(error: unknown) {
	return redactSecrets(error instanceof Error ? error.message : String(error))
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, 1000);
}
