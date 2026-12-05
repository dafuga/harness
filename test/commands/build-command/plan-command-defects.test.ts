import { afterEach, expect, test, vi } from 'vitest';
import { settleSharedParts } from '../../../src/commands/development-tooling/build-command/settleSharedParts';
import { markPlan } from '../../../src/commands/development-tooling/build-command/componentRegistryPlan';
import { selectionPrompt } from '../../../src/commands/development-tooling/build-command/designCropFacts';
import * as structuredCall from '../../../src/adapters/agents-providers/module-task-runner-adapter/structuredDesignCall';
import { runDesignStages } from '../../../src/commands/development-tooling/build-command/designPlanStages';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const tempDirs: string[] = [];
afterEach(async () => {
	vi.restoreAllMocks();
	while (tempDirs.length) await rm(tempDirs.pop()!, { recursive: true, force: true });
});

test('Defect 1: settleSharedParts preserves reuse/adapt against existing shared-primitives', () => {
	const part = {
		name: 'Snooze button',
		description: 'Clock icon button to snooze a reminder',
		usedBy: ['Work reminders'],
		decision: 'reuse' as const,
		library: 'ScheduleButton'
	};
	const settled = settleSharedParts(
		[part],
		['HubRemindersPage', 'Work reminders'],
		[],
		['ScheduleButton', 'StatusChip']
	);
	expect(settled.components[0]).toMatchObject({
		name: 'Snooze button',
		decision: 'reuse',
		library: 'ScheduleButton'
	});
	const namedMatch = settleSharedParts(
		[{ ...part, name: 'StatusChip', library: 'Existing shared-primitives' }],
		['HubRemindersPage', 'Work reminders'],
		[],
		['ScheduleButton', 'StatusChip']
	);
	expect(namedMatch.components[0]).toMatchObject({
		name: 'StatusChip',
		decision: 'reuse',
		library: 'StatusChip'
	});
});

test('Defect 1: markPlan resolves a shared part matched to an existing library component name', () => {
	const marks = markPlan(
		{
			name: 'HubRemindersPage',
			main: [],
			shared: [{ name: 'Snooze button', decision: 'reuse', library: 'ScheduleButton' }]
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

test('Defect 4: selectionPrompt instructs selecting one representative instance for singular items', () => {
	expect(selectionPrompt).toMatch(/singular|never select the whole list/i);
});

const stageResponses = {
	data: { data: [{ name: 'Reminders store', description: 'Loads reminders', usedBy: ['Work'] }] },
	main: { sections: [{ name: 'Work reminders', description: 'Work list' }] },
	shared: {
		components: [{ name: 'Status chip', description: 'Due chip', usedBy: ['Work reminders'], decision: 'reuse', library: 'StatusChip' }]
	}
};

async function captureStagePrompts() {
	const prompts: Record<string, string> = {};
	vi.spyOn(structuredCall, 'structuredDesignCall').mockImplementation(async (_cwd, req) => {
		let stage: keyof typeof stageResponses = 'shared';
		if (req.prompt.startsWith('Step 1.')) stage = 'data';
		else if (req.prompt.startsWith('Step 2.')) stage = 'main';
		prompts[stage] = req.prompt;
		return { model: 'claude-haiku-5-5', costUsd: 0, usage: {}, data: stageResponses[stage] } as never;
	});
	const run = await mkdtemp(join(tmpdir(), 'plan-defects-'));
	tempDirs.push(run);
	const board = (name: string, file: string) => ({
		picture: { name, file, sha256: 'abc', width: 1440, height: 960, x: 0, y: 0, bytes: Buffer.alloc(0) },
		elements: [],
		layouts: [],
		repoModules: { entries: [], allPaths: new Set<string>() }
	});
	await runDesignStages(
		{ name: 'HubRemindersPage', cwd: process.cwd(), budget: 1, verbose: false },
		run,
		[board('Desktop', 'artboard-0.png'), board('Phone', 'artboard-1.png')],
		[]
	);
	return prompts;
}

test('Defects 1, 3, 5, 6: runDesignStages prompts cover shared-primitives, alternate artboards, no duplicates, and per-row actions', async () => {
	const prompts = await captureStagePrompts();
	expect(prompts.data).toMatch(/check|complete/i);
	expect(prompts.data).toMatch(/snooze|schedule|clock/i);
	expect(prompts.main).toMatch(/chips|single rows|list items/i);
	expect(prompts.main).not.toContain('include only parts visible on the primary');
	expect(prompts.shared).not.toContain('include only parts visible on the primary');
	expect(prompts.shared).toMatch(/Tablet|Phone|alternate/i);
	expect(prompts.shared).toContain('StatusChip');
	expect(prompts.shared).toContain('ScheduleButton');
});
