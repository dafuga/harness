import { test, vi } from 'vitest';
import type { GitHubAppAdapter } from '../../src/adapters/agents-providers/GitHubAppAdapter';
import type { HealthProbeAdapter } from '../../src/adapters/agents-providers/HealthProbeAdapter';
import type { TrackerCliAdapter } from '../../src/adapters/agents-providers/TrackerCliAdapter';
import { assistantTools } from '../../src/services/agents-providers/project-assistant-service/assistantTools';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

const unitId = 'service.agents-providers-project-assistant-service-assistant-tools';
const symbol = 'assistantTools';

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	return recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

function fakeGitHub(): GitHubAppAdapter {
	return {
		repoPath: '/repos/o/r',
		repoQualifier: 'repo:o/r',
		read: vi.fn(),
		createIssue: vi.fn()
	} as unknown as GitHubAppAdapter;
}

function fakeTracker(list: (status?: string) => Promise<unknown> = vi.fn()): TrackerCliAdapter {
	return { list, show: vi.fn(), add: vi.fn(), launch: vi.fn() } as unknown as TrackerCliAdapter;
}

function fakeHealth(names: string[]): HealthProbeAdapter {
	return { names: () => names, probe: vi.fn() } as unknown as HealthProbeAdapter;
}

test('Lists the read tools first and the three write tools last', () => {
	const inputs = { githubRepoPath: '/repos/o/r', healthTargets: ['web'] };
	const tools = assistantTools(fakeGitHub(), fakeTracker(), fakeHealth(inputs.healthTargets));
	const names = tools.map((tool) => tool.name);
	const writes = tools.map((tool) => tool.write);

	expect(names).toEqual([
		'github_search_issues',
		'github_get_issue',
		'github_get_pull',
		'github_read_file',
		'github_list_runs',
		'github_run_jobs',
		'tracker_list',
		'tracker_show',
		'health_check',
		'create_github_issue',
		'create_tracker_item',
		'launch_tracker_item'
	]);
	expect(writes).toEqual([
		false,
		false,
		false,
		false,
		false,
		false,
		false,
		false,
		false,
		true,
		true,
		true
	]);
	record('lists-reads-first-then-three-writers', [
		{ name: 'tool names in the documented read-then-write order', input: inputs, output: names },
		{ name: 'only the last three tools carry write true', input: inputs, output: writes }
	]);
});

test('Limits the health check target to the configured names', () => {
	const inputs = { healthTargets: ['web', 'api'] };
	const tools = assistantTools(fakeGitHub(), fakeTracker(), fakeHealth(inputs.healthTargets));
	const health = tools.find((tool) => tool.name === 'health_check');

	expect(health).toBeDefined();
	expect(health?.input.properties).toEqual({
		target: { type: 'string', enum: ['web', 'api'] }
	});
	expect(health?.input.required).toEqual(['target']);
	record('health-check-enumerates-configured-targets', [
		{
			name: 'health target enum matches the configured names',
			input: inputs,
			output: health?.input
		}
	]);
});

test('Runs the tracker list tool through the tracker adapter', async () => {
	const inputs = { status: 'open' };
	const list = vi.fn(async () => [
		{ id: 'abc123', title: 'Ship', status: 'open', stage: 'build', priority: 'P1' }
	]);
	const tools = assistantTools(fakeGitHub(), fakeTracker(list), fakeHealth(['web']));
	const tool = tools.find((candidate) => candidate.name === 'tracker_list');

	expect(tool).toBeDefined();
	const result = await tool?.run(inputs);

	expect(list).toHaveBeenCalledWith('open');
	expect(result).toEqual({ text: 'abc123 [open/build/P1] Ship', sources: [] });
	record('tracker-list-runs-through-tracker-adapter', [
		{
			name: 'open status reaches the tracker and formats one line',
			input: inputs,
			output: result
		}
	]);
});
