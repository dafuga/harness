import { expect, test } from 'vitest';
import { appSlots, pageJobs } from '../../../src/utils/development-tooling/appBuildWorker';

test('reserve RAM and limit a Mac to one active job', () => {
	expect(appSlots('darwin', 32, 64, 16)).toBe(1);
	expect(appSlots('linux', 8, 64, 8)).toBe(0);
	expect(appSlots('linux', 16, 32, 8)).toBe(2);
	expect(appSlots('linux', 54, 62, 8)).toBe(6);
});

test('include the selected pages and their layout states without other pages', () => {
	const jobs = pageJobs(process.cwd(), ['PlansPage', 'AgentsPage', 'VaultPage']);
	expect(jobs).toHaveLength(72);
	expect(jobs.filter((j) => j.shot?.part === 'AppShell')).toHaveLength(36);
	expect(new Set(jobs.map((j) => j.shot?.part))).toEqual(
		new Set(['PlansPage', 'AgentsPage', 'VaultPage', 'AppShell'])
	);
	expect(() => pageJobs(process.cwd(), ['MissingPage'])).toThrow(/Unknown/);
});
