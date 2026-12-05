import { afterEach, describe, expect, test, vi } from 'vitest';
import { settleSharedParts } from '../../../src/commands/development-tooling/build-command/settleSharedParts';
import { markPlan } from '../../../src/commands/development-tooling/build-command/componentRegistryPlan';
import { selectionPrompt } from '../../../src/commands/development-tooling/build-command/designCropFacts';
import * as structuredCall from '../../../src/adapters/agents-providers/module-task-runner-adapter/structuredDesignCall';
import { runDesignStages } from '../../../src/commands/development-tooling/build-command/designPlanStages';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

describe('plan command pilot defect regressions', () => {
	const tempDirs: string[] = [];

	afterEach(async () => {
		vi.restoreAllMocks();
		while (tempDirs.length) await rm(tempDirs.pop()!, { recursive: true, force: true });
	});

	test('Defect 1: settleSharedParts preserves reuse/adapt against existing shared-primitives when design library is empty', () => {
		const part = {
			name: 'Snooze button',
			description: 'Clock icon button to snooze a reminder',
			usedBy: ['Work reminders'],
			decision: 'reuse' as const,
			library: 'ScheduleButton'
		};
		const settled = (
			settleSharedParts as (
				parts: (typeof part)[],
				owners: string[],
				library: string[],
				existing?: string[]
			) => ReturnType<typeof settleSharedParts>
		)([part], ['HubRemindersPage', 'Work reminders'], [], ['ScheduleButton', 'StatusChip']);
		expect(settled.components[0]).toMatchObject({
			name: 'Snooze button',
			decision: 'reuse',
			library: 'ScheduleButton'
		});
	});

	test('Defect 1: markPlan resolves a shared part matched to an existing library component name', () => {
		const marks = markPlan(
			{
				name: 'HubRemindersPage',
				main: [],
				shared: [{ name: 'Snooze button', decision: 'reuse', library: 'ScheduleButton' } as never]
			},
			[],
			{
				page: 'HubRemindersPage',
				package: 'packages/hub',
				exists: (path) => path.endsWith('/ScheduleButton.svelte')
			}
		);
		expect(marks[0]).toMatchObject({
			part: 'Snooze button',
			mark: 'reuse-existing',
			target: 'packages/hub/src/components/shared-primitives/ScheduleButton.svelte'
		});
	});

	test('Defect 4: selectionPrompt instructs selecting one representative instance for singular repeated items', () => {
		expect(selectionPrompt).toMatch(/singular|never select the whole list/i);
	});

	test('Defects 1, 3, 5, 6: runDesignStages prompts include shared-primitives, alternate-artboard parts, no duplicate controls in main, and per-row actions in data', async () => {
		const prompts: Record<string, string> = {};
		vi.spyOn(structuredCall, 'structuredDesignCall').mockImplementation(async (_cwd, req) => {
			if (req.prompt.startsWith('Step 1.')) {
				prompts.data = req.prompt;
				return {
					model: 'claude-haiku-5-5',
					costUsd: 0,
					usage: {},
					data: {
						data: [{ name: 'Reminders store', description: 'Loads reminders', usedBy: ['Work'] }]
					}
				} as never;
			}
			if (req.prompt.startsWith('Step 2.')) {
				prompts.main = req.prompt;
				return {
					model: 'claude-haiku-5-5',
					costUsd: 0,
					usage: {},
					data: {
						sections: [{ name: 'Work reminders', description: 'Work list' }]
					}
				} as never;
			}
			prompts.shared = req.prompt;
			return {
				model: 'claude-haiku-5-5',
				costUsd: 0,
				usage: {},
				data: {
					components: [
						{
							name: 'Status chip',
							description: 'Due status chip',
							usedBy: ['Work reminders'],
							decision: 'reuse',
							library: 'StatusChip'
						}
					]
				}
			} as never;
		});

		const run = await mkdtemp(join(tmpdir(), 'plan-defects-'));
		tempDirs.push(run);
		const board = (name: string, file: string) => ({
			picture: { name, file, width: 1440, height: 960, x: 0, y: 0, bytes: Buffer.alloc(0) },
			elements: [],
			layouts: [],
			repoModules: { entries: [], allPaths: new Set<string>() }
		});
		await runDesignStages(
			{ name: 'HubRemindersPage', cwd: process.cwd(), budget: 1, verbose: false } as never,
			run,
			[board('Desktop', 'artboard-0.png'), board('Phone', 'artboard-1.png')] as never,
			[]
		);

		// Defect 6: per-row actions (check/complete, clock/snooze, expand/Show N more)
		expect(prompts.data).toMatch(/check|complete/i);
		expect(prompts.data).toMatch(/snooze|schedule|clock/i);
		// Defect 3: forbid individual repeated controls (chips, badges, buttons, single rows) in main
		expect(prompts.main).toMatch(/chips|single rows|list items/i);
		// Defect 5: do not exclude parts only visible on Tablet/Phone
		expect(prompts.main).not.toContain('include only parts visible on the primary');
		expect(prompts.shared).not.toContain('include only parts visible on the primary');
		expect(prompts.shared).toMatch(/Tablet|Phone|alternate/i);
		// Defect 1: include existing shared-primitives in shared prompt
		expect(prompts.shared).toContain('StatusChip');
		expect(prompts.shared).toContain('ScheduleButton');
	});
});
