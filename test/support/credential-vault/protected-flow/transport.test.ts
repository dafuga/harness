import { createECDH } from 'node:crypto';
import { rmSync } from 'node:fs';
import { test, expect } from 'vitest';
import { createTempDirectory } from '../../temporary';
import { spawnSync } from 'node:child_process';
import { compile } from './runner';

// Stop at binding. No broker, session, profile or network.
test.skipIf(process.platform !== 'darwin')(
	'native binding aborts on an invalid receipt without sending another proof',
	async () => {
		const root = await createTempDirectory('pf-unit-', '/tmp');
		try {
			const input =
				[
					{ credential: 't'.repeat(43) },
					{ id_token: 'fixture' },
					{ status: 'bound', deviceId: 'wrong' }
				]
					.map((value) => Buffer.from(JSON.stringify(value)).toString('base64'))
					.join('\n') + '\n';
			const child = spawnSync(
				compile(root, createECDH('prime256v1').generateKeys().toString('base64url')),
				[],
				{
					env: {},
					input,
					timeout: 10000,
					encoding: 'utf8'
				}
			);
			expect(child.status).toBe(1);
			const frames = child.stdout
				.trim()
				.split('\n')
				.map((line) => JSON.parse(line));
			expect(frames.map((item) => item.path)).toEqual(['session', 'assert', '/v1/device/bind']);
			const binding = JSON.parse(Buffer.from(frames[2].body, 'base64').toString());
			expect(binding.deviceId).toBe('harness-iphone');
			expect(binding.signingKey !== binding.decisionKey).toBe(true);
		} finally {
			rmSync(root, { recursive: true, force: true });
		}
	},
	200000
);
