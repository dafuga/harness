import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { senderConfig } from '../support/xDigestConfig';
import { xDigestSlack } from '../../src/workflows/agents-providers/run-x-digest-send/xDigestSlack';
import { createTempDirectory } from '../support/temporary';

const UNIT = 'workflow.agents-providers-run-x-digest-send-x-digest-slack';
const SYMBOL = 'xDigestSlack';
const config = senderConfig().slack;
const dirs: string[] = [];

afterEach(async () => {
	vi.unstubAllGlobals();
	await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function auditPath(): Promise<string> {
	const dir = await createTempDirectory('xdigest-slack-');
	dirs.push(dir);
	return join(dir, 'audit.ndjson');
}

function stubSlack(posted: unknown[], botId = 'B1') {
	const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
		if (String(url).endsWith('auth.test'))
			return Response.json({ ok: true, team_id: 'T1', bot_id: botId, user_id: 'U1' });
		posted.push(JSON.parse(String(init?.body)));
		return Response.json({ ok: true, channel: 'D1', ts: '1.000001' });
	});
	vi.stubGlobal('fetch', fetch);
	return fetch;
}

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	recordExampleCases(
		{ unitId: UNIT, symbol: SYMBOL, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

test('Posts the text to the configured direct message', async () => {
	const posted: unknown[] = [];
	stubSlack(posted);
	const send = xDigestSlack(config, await auditPath(), async () => 'xoxb-test-only');
	const result = await send('hello');
	expect(result).toMatchObject({
		status: 'sent',
		receipt: { channelId: 'D1', messageId: '1.000001' }
	});
	expect(posted).toHaveLength(1);
	expect(posted[0]).toMatchObject({ channel: 'D1', text: 'hello' });
	record('sends-to-dm', [{ name: 'hello is posted to D1', input: 'hello', output: result }]);
});

test('Each send appends attempt and result audit lines without the token', async () => {
	const path = await auditPath();
	stubSlack([]);
	await xDigestSlack(config, path, async () => 'xoxb-test-only')('hello');
	const text = await readFile(path, 'utf8');
	const kinds = text
		.trim()
		.split('\n')
		.map((line) => (JSON.parse(line) as { kind: string }).kind);
	expect(kinds).toEqual(['send-attempt', 'send-result']);
	expect(text).not.toContain('xoxb-test-only');
	expect(text).not.toContain('hello');
	record('audited', [
		{ name: 'each send writes attempt then result', input: 'hello', output: kinds }
	]);
});

test('A token for another bot sends nothing', async () => {
	const posted: unknown[] = [];
	stubSlack(posted, 'B2');
	const send = xDigestSlack(config, await auditPath(), async () => 'xoxb-test-only');
	const result = await send('hello');
	expect(result).toMatchObject({ status: 'refused', code: 'identity-mismatch' });
	expect(posted).toHaveLength(0);
	record('identity-mismatch', [
		{ name: 'token for another bot sends nothing', input: 'hello', output: result }
	]);
});

test('The token is fetched on demand and a bad one is refused', async () => {
	const fetch = vi.fn();
	vi.stubGlobal('fetch', fetch);
	const token = vi.fn(async () => 'bad');
	const send = xDigestSlack(config, await auditPath(), token);
	expect(token).not.toHaveBeenCalled();
	const result = await send('hello');
	expect(result).toMatchObject({ status: 'refused', code: 'credential-unavailable' });
	expect(token).toHaveBeenCalledTimes(1);
	expect(fetch).not.toHaveBeenCalled();
	record('token-per-send', [
		{ name: 'bad token is refused without a fetch', input: 'hello', output: result }
	]);
});

test('A relative audit path is refused at construction', () => {
	const message = 'A platform audit log requires an absolute path.';
	let error: unknown;
	try {
		xDigestSlack(config, 'audit.ndjson', async () => 'xoxb-test-only');
	} catch (caught) {
		error = caught;
	}
	expect(error).toBeInstanceOf(TypeError);
	expect((error as Error).message).toBe(message);
	record('relative-audit-path', [
		{ name: 'relative audit path is refused', input: 'audit.ndjson', error: message }
	]);
});
