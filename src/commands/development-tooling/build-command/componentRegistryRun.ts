// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import { taskBuildSchema } from './buildTaskSchema';
import { activeParts } from './buildTaskSelect';
import { runTaskBuild } from './buildTaskStages';
import type { BuiltPartInput, PublishedPlan, TaskBuildPorts } from './buildTask.types';
import type { SaveReceipt } from './buildTaskRun.types';
import { flipPassed, followPlan, settleFollowed } from './componentRegistryBuild';
import type { LiveReceipt } from './liveReceipt.types';

const listedPart = taskBuildSchema.shape.parts.element.extend({
	registry: z
		.object({
			mark: z.enum(['reuse-existing', 'reuse-planned', 'new-shared', 'page-specific']),
			...{ component: z.string().optional(), target: z.string().optional() },
			...{ owner: z.string().optional(), branch: z.string().optional() },
			...{ commit: z.string().optional(), backdrop: z.boolean().optional() },
			state: z.enum(['reuse', 'wait', 'build', 'differs']).optional(),
			...{ published: z.boolean().optional(), reason: z.string().optional() }
		})
		.optional()
});

/** The receipt's record of a task build, with what each part is on the shared-component list. */
export const listedTaskBuild = taskBuildSchema.extend({ parts: z.array(listedPart) });

/**
 * A task build that follows its plan's marks. Before the build, every marked part is settled
 * against the list: reused, waited for, or built here. As each wave lands, the components this
 * build made are flipped to EXISTING at once. At the end the list is told of what failed. A
 * build whose effects have no list, or whose plan has no marks, runs exactly as it did.
 */
export async function runListedBuild(
	receipt: LiveReceipt,
	plan: PublishedPlan,
	ports: TaskBuildPorts,
	save: SaveReceipt
) {
	const build = receipt.taskBuild!;
	if (!ports.registry || !build.parts.some((part) => part.registry))
		return runTaskBuild(receipt, plan, ports, save);
	const run = { receipt, build, plan, ports, save: () => save(receipt) };
	const scope = activeParts(build);
	await followPlan(run, scope);
	const land = async (parts: BuiltPartInput[]) => {
		const commit = await ports.land(parts);
		const targets = parts.map((part) => part.files[0]);
		await flipPassed(run, targets, commit);
		return commit;
	};
	const done = await runTaskBuild(receipt, plan, { ...ports, land }, save);
	await settleFollowed(run, scope);
	return done;
}
