import { mkdirSync, writeFileSync, readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { previewMain } from '../../scripts/ios-acceptance-simulator';
import { vi, test } from 'vitest';
import { expect } from '../../../../test/verificationExpect';
import { recordExampleCases } from '../../../../test/support/recordExampleCases';
import { loopbackArgument, localOrigin, redacted } from '../../scripts/ios-acceptance-guards';

test('allows only loopback http origins with a port', () => {
	const accepted = localOrigin('http://127.0.0.1:8787');
	const rejected = [
		'http://localhost:8787',
		'https://127.0.0.1:8787',
		'http://127.0.0.1:8787/'
	].map(localOrigin);
	expect(accepted).toBe(true);
	expect(rejected).toEqual([false, false, false]);
	expect(loopbackArgument).toBe('-HarnessRemoteLoopback');
	recordExampleCases(
		{
			unitId: 'desktop.script.ios-acceptance-guards',
			symbol: 'localOrigin',
			state: 'allows-only-loopback-http-origins-with-a-port',
			evidence: 'examples-cases',
			file: 'allows-only-loopback-http-origins-with-a-port.json'
		},
		[
			{ name: 'loopback relay origin', input: 'http://127.0.0.1:8787', output: accepted },
			{ name: 'localhost alias is refused', input: 'http://localhost:8787', output: rejected[0] },
			{ name: 'secure scheme is refused', input: 'https://127.0.0.1:8787', output: rejected[1] },
			{ name: 'trailing path is refused', input: 'http://127.0.0.1:8787/', output: rejected[2] }
		]
	);
});

test('redacts pairing codes in written and compact forms', () => {
	const text = 'Pairing code K7Q2-9WXM accepted; typed K7Q29WXM instead';
	const result = redacted(text, ['K7Q2-9WXM']);
	expect(result).toBe('Pairing code [hidden] accepted; typed [hidden] instead');
	recordExampleCases(
		{
			unitId: 'desktop.script.ios-acceptance-guards',
			symbol: 'redacted',
			state: 'redacts-pairing-codes-in-written-and-compact-forms',
			evidence: 'examples-cases',
			file: 'redacts-pairing-codes-in-written-and-compact-forms.json'
		},
		[
			{
				name: 'hide the pairing code with and without separators',
				input: { text, secrets: ['K7Q2-9WXM'] },
				output: result
			}
		]
	);
});

const run = '71c71c76-4129-4d02-bf15-b7a6499a2d84';
const origin = 'https://proof-0zrebk.dafuga-harness.pages.dev';
const target = 'A'.repeat(32);
function stubTab(failure: string, resource: string, messages: string[], close: () => void) {
	vi.stubGlobal(
		'WebSocket',
		class {
			static OPEN = 1;
			readyState = 1;
			close = close;
			onmessage?: (event: { data: string }) => void;
			constructor(endpoint: string) {
				expect(endpoint).toBe('ws://127.0.0.1:9333/devtools/page/' + target);
			}
			send(raw: string) {
				const { id, method, params } = JSON.parse(raw);
				if (method === 'Page.navigate') expect(params.url).toBe(origin);
				messages.push(method);
				const result =
					method === 'Page.navigate'
						? { errorText: 'failed' }
						: {
								frameTree: {
									frame: {
										id: 'frame',
										url: 'about:blank',
										urlFragment: '#harness-' + (failure === 'foreign marker' ? run : resource)
									}
								}
							};
				this.onmessage?.({ data: JSON.stringify({ id, result }) });
			}
		}
	);
}
test
	.runIf(process.platform === 'darwin')
	.each(['foreign marker', 'navigation failure', 'wrong target'])(
	'%s closes the managed tab before simulator launch',
	async (failure) => {
		const root = mkdtempSync(join(tmpdir(), 'preview-'));
		const resource = '7966597f-0e6b-4d2e-9973-a0dffb725ebe';

		function receipt(id: string, value: object) {
			mkdirSync(join(root, id), { mode: 0o700 });
			writeFileSync(join(root, id, 'resource.json'), JSON.stringify(value), { mode: 0o600 });
			writeFileSync(join(root, id, 'ready'), '');
		}
		const calls = join(root, 'calls');
		const device = { name: 'Harness run ' + run, state: 'Booted', udid: run };
		const close = vi.fn();
		try {
			receipt(run, { kind: 'simulator', udid: run });
			receipt(resource, {
				kind: 'tab',
				browser: run,
				target: failure === 'wrong target' ? 'B'.repeat(32) : target
			});
			vi.stubEnv('HARNESS_TRACKER_HYGIENE', root);
			vi.stubEnv('HARNESS_TRACKER_NODE', 'daniel-primary-mbp');
			vi.stubEnv('PATH', root);
			const script = (name: string, body: string) =>
				writeFileSync(join(root, name), '#!/bin/sh\necho "$*" >> "' + calls + '"\n' + body, {
					mode: 0o700
				});
			script('xcrun', `echo '${JSON.stringify({ devices: { ios: [device] } })}'`);
			script('harness', `echo '${JSON.stringify({ resource, target, closed: resource })}'`);
			const messages: string[] = [];
			stubTab(failure, resource, messages, close);
			await expect(previewMain(['--preview-owner', run])).rejects.toThrow();
			expect(readFileSync(calls, 'utf8').trim().split('\n')).toEqual([
				'simctl list devices -j',
				'hygiene tab --persistent about:blank',
				'hygiene close ' + resource
			]);
			const expected = failure === 'wrong target' ? [] : ['Page.getFrameTree'];
			if (failure === 'navigation failure') expected.push('Page.navigate');
			expect(messages).toEqual(expected);
			expect(close).toHaveBeenCalledTimes(expected.length ? 1 : 0);
		} finally {
			vi.unstubAllGlobals();
			vi.unstubAllEnvs();
			rmSync(root, { recursive: true, force: true });
		}
	}
);
