import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { ModuleTask } from '../../../src/repositories/agents-providers/ModuleTaskRepository.types';
import { taskDesignImages } from '../../../src/services/agents-providers/module-task-worker-service/taskDesignImages';
import { taskFrameInputs } from '../../../src/services/agents-providers/module-task-worker-service/taskWorkspace';
import { syntheticPng } from '../../support/syntheticPng';

let worktree: string;
const crop = 'plans/hub-lists/shared-1.png';
const task = (designImages?: string[]) =>
	({ module: { id: 'hub.part' }, ...(designImages ? { designImages } : {}) }) as ModuleTask;

beforeAll(async () => {
	worktree = await mkdtemp(join(tmpdir(), 'task-design-'));
	await mkdir(join(worktree, 'plans/hub-lists'), { recursive: true });
	await writeFile(join(worktree, crop), syntheticPng(42, 21));
});
afterAll(() => rm(worktree, { recursive: true, force: true }));

describe('the design pictures a task names', () => {
	test('are found in the task working folder, as paths the runner can read', () => {
		expect(taskDesignImages(worktree, task([crop]))).toEqual([join(worktree, crop)]);
	});

	test('are left out when the committed file is not there: the brief still names its path', () => {
		expect(taskDesignImages(worktree, task(['plans/hub-lists/gone.png', crop]))).toEqual([
			join(worktree, crop)
		]);
	});

	test('never reach outside the working folder', () => {
		expect(taskDesignImages(worktree, task(['../outside.png', '/etc/hosts']))).toEqual([]);
	});

	test('a task that names none has none', () => {
		expect(taskDesignImages(worktree, task())).toEqual([]);
	});

	test('go to the worker with its prompt, ahead of any frame feedback', async () => {
		const inputs = await taskFrameInputs(worktree, task([crop]), worktree, 'Build it.');
		expect(inputs.images).toEqual([join(worktree, crop)]);
		expect(inputs.prompt).toBe('Build it.');
	});
});
