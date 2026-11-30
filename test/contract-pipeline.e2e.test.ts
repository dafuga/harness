import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';
import { snapshot } from './support/resourceFixture';

it('sends the Claude CLI a supported structured-output schema', async () => {
	const tools = await mkdtemp(join(tmpdir(), 'harness-contract-cli-'));
	const draft = {
		modules: [{ id: 'example.unit', responsibility: 'Format an example.', dependencies: [] }]
	};
	const model = 'claude-sonnet-5-5-20261101';
	const usage = { input_tokens: 43, output_tokens: 19, cache_read_input_tokens: 7 };
	try {
		await writeFile(
			join(tools, 'claude'),
			`#!/bin/sh
case "$*" in *http://json-schema.org/draft-07/schema#*pattern*) ;; *) exit 1 ;; esac
test "$HARNESS_RESOURCE_PRIORITY" = agent-test || exit 2
printf '%s\\n' '${JSON.stringify({ type: 'system', subtype: 'init', model })}'
printf '%s\\n' '${JSON.stringify({ type: 'result', subtype: 'success', structured_output: draft, total_cost_usd: 0, usage, modelUsage: { [model]: {} } })}'
`,
			{ mode: 0o700 }
		);
		const { stdout } = await promisify(execFile)(
			'bun',
			[
				'-e',
				`import { liveAdapters } from './scripts/contract-pipeline/liveAdapters';
import { moduleMapSchema } from './scripts/contract-pipeline/pipelineSchemas';
import { ResourceQueueRepository } from './src/services/execution-runtimes/resource-queue-service/ResourceQueueRepository';
import { resourceConfig, saveResourceConfig } from './src/utils/execution-runtimes/resourceConfig';
const home = process.env.HARNESS_RESOURCES_HOME;
saveResourceConfig({ ...resourceConfig(home), pollMs: 10_000 }, home);
const queue = new ResourceQueueRepository(home);
queue.saveSnapshot({ ...${JSON.stringify(snapshot())}, sampledAt: Date.now() });
queue.close();
const result = await liveAdapters(process.cwd()).model({
	stage: 'plan', prompt: 'MOCK contract plan', schema: moduleMapSchema,
	budget: 1, signal: AbortSignal.timeout(15_000)
});
console.log(JSON.stringify(result));`
			],
			{
				env: {
					...process.env,
					PATH: tools + delimiter + process.env.PATH,
					HARNESS_RESOURCES_HOME: join(tools, 'resources'),
					HARNESS_RESOURCE_LEASE: undefined,
					HARNESS_RESOURCE_PRIORITY: 'agent-test'
				},
				timeout: 20_000
			}
		);
		expect(JSON.parse(stdout)).toEqual({ data: draft, model, costUsd: 0, usage });
	} finally {
		await rm(tools, { recursive: true, force: true });
	}
}, 25_000);
