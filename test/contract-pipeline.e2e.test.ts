import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';

it('sends the Claude CLI a supported structured-output schema', async () => {
	const tools = await mkdtemp(join(tmpdir(), 'harness-contract-cli-'));
	const draft = {
		modules: [{ id: 'example.unit', responsibility: 'Format an example.', dependencies: [] }]
	};
	const model = 'claude-sonnet-5-5';
	try {
		await writeFile(
			join(tools, 'claude'),
			`#!/usr/bin/env bun
const schema = JSON.parse(process.argv[process.argv.indexOf('--json-schema') + 1]);
if (schema.$schema !== 'http://json-schema.org/draft-07/schema#') process.exit(1);
if (!schema.properties.modules.items.properties.id.pattern) process.exit(2);
console.log(JSON.stringify({ type: 'system', subtype: 'init', model: '${model}' }));
console.log(JSON.stringify({
	type: 'result', subtype: 'success', structured_output: ${JSON.stringify(draft)}, total_cost_usd: 0
}));
`,
			{ mode: 0o700 }
		);
		const { stdout } = await promisify(execFile)(
			'bun',
			[
				'-e',
				`import { liveAdapters } from './scripts/contract-pipeline/liveAdapters';
import { moduleMapSchema } from './scripts/contract-pipeline/pipelineSchemas';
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
					HARNESS_RESOURCES_HOME: join(tools, 'resources')
				},
				timeout: 20_000
			}
		);
		expect(JSON.parse(stdout)).toEqual({ data: draft, model, costUsd: 0 });
	} finally {
		await rm(tools, { recursive: true, force: true });
	}
});
