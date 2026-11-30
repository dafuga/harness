import { expect, test } from 'vitest';
import { readTrackerDevicePrompt } from '../../../src/utils/projects-sessions/runTrackerProviderDeviceLogin';
import type { DeviceSignInPrompt } from '../../../src/utils/projects-sessions/trackerDeviceSignIn.types';

const expiresAt = '2026-11-29T17:26:00.000Z';

async function* output(...chunks: string[]) {
	for (const part of chunks) yield new TextEncoder().encode(part);
}

test('extracts only the official device challenge and drains later process output', async () => {
	const prompts: DeviceSignInPrompt[] = [];
	await readTrackerDevicePrompt(
		output(
			' unrelated preview\n https://auth.openai.com/codex/device\n',
			' 2. Enter this one-time code \x1b[90m(expires in 15 minutes)\x1b[0m\n',
			' \x1b[94mMOCK-1234\x1b[0m\n',
			' private fixture output\n'
		),
		{ provider: 'codex', expiresAt },
		(prompt) => prompts.push(prompt)
	);
	expect(prompts).toEqual([{ provider: 'codex', expiresAt, code: 'MOCK-1234' }]);
});

test('drops foreign links, oversized buffers and malformed codes', async () => {
	const prompts: DeviceSignInPrompt[] = [];
	await readTrackerDevicePrompt(
		output(
			' https://example.invalid/codex/device\n 2. Enter this one-time code (expires in 15 minutes)\n MOCK-1234\n',
			'0'.repeat(9000),
			' https://auth.openai.com/codex/device\n 2. Enter this one-time code (expires in 15 minutes)\n MOCK-1234\n'
		),
		{ provider: 'codex', expiresAt },
		(prompt) => prompts.push(prompt)
	);
	await readTrackerDevicePrompt(
		output('! First copy your one-time code: TOKEN-XYZ\n'),
		{ provider: 'github', expiresAt },
		(prompt) => prompts.push(prompt)
	);
	expect(prompts).toEqual([]);
});
