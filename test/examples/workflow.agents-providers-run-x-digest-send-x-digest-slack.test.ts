import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, test, vi } from 'vitest';
import { xDigestSlack } from '../../src/workflows/agents-providers/run-x-digest-send/xDigestSlack';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { senderConfig } from '../support/xDigestConfig';

const unitId = 'workflow.agents-providers-run-x-digest-send-x-digest-slack';
const symbol = 'xDigestSlack';
const config = senderConfig().slack;
const secretToken = 'xoxb-test-only';
const refusedMessage = 'A platform audit log requires an absolute path.';
const tempDirs: string[] = [];

afterEach(async () => {
	vi.unstubAllGlobals();
	await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

/** Fakes Slack `auth.test` and `chat.postMessage` without touching the network. */
function stubSlack(botId = 'B1') {
	const posts: Record<string, unknown>[] = [];
	const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
		if (String(url).endsWith('auth.test'))
			return Response.json({ ok: true, team_id: 'T1', bot_id: botId, user_id: 'U1' });
		posts.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
		return Response.json({ ok: true, channel: 'D1', ts: '1.000001' });
	});
	vi.stubGlobal('fetch', fetchMock);
	return { fetchMock, posts };
}

async function tempAuditPath(): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), 'x-digest-slack-'));
	tempDirs.push(dir);
	return join(dir, 'audit.ndjson');
}

test('Posts the text to the configured direct message', async () => {
	const { posts } = stubSlack();
	const send = xDigestSlack(config, await tempAuditPath(), async () => secretToken);
	const result = await send('hello');
	expect(result).toMatchObject({
		status: 'sent',
		receipt: { channelId: 'D1', messageId: '1.000001' }
	});
	expect(posts).toHaveLength(1);
	expect(posts[0]).toMatchObject({ channel: 'D1', text: 'hello' });
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'sends-to-dm',
			evidence: 'examples-cases',
			file: 'sends-to-dm.json'
		},
		[
			{
				name: 'text is posted to the configured direct message',
				input: { text: 'hello' },
				output: { status: 'sent', receipt: result.status === 'sent' ? result.receipt : null, posts }
			}
		]
	);
});

test('Each send appends attempt and result audit lines without the token', async () => {
	stubSlack();
	const audit = await tempAuditPath();
	const send = xDigestSlack(config, audit, async () => secretToken);
	await send('hello');
	const text = await readFile(audit, 'utf8');
	const lines = text
		.trim()
		.split('\n')
		.map((line) => JSON.parse(line) as { kind: string });
	const kinds = lines.map((line) => line.kind);
	expect(kinds).toEqual(['send-attempt', 'send-result']);
	expect(text).not.toContain(secretToken);
	expect(text).not.toContain('hello');
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'audited',
			evidence: 'examples-cases',
			file: 'audited.json'
		},
		[
			{
				name: 'attempt and result lines are appended without the token or text',
				input: { text: 'hello' },
				output: {
					kinds,
					containsToken: text.includes(secretToken),
					containsText: text.includes('hello')
				}
			}
		]
	);
});

test('A token for another bot sends nothing', async () => {
	const { fetchMock, posts } = stubSlack('B2');
	const send = xDigestSlack(config, await tempAuditPath(), async () => secretToken);
	const result = await send('hello');
	expect(result).toMatchObject({ status: 'refused', code: 'identity-mismatch' });
	expect(posts).toHaveLength(0);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'identity-mismatch',
			evidence: 'examples-cases',
			file: 'identity-mismatch.json'
		},
		[
			{
				name: 'auth.test bot id mismatch refuses the send',
				input: { text: 'hello', authBotId: 'B2' },
				output: {
					status: result.status,
					code: 'code' in result ? result.code : null,
					postedCount: posts.length,
					authCalls: fetchMock.mock.calls.length
				}
			}
		]
	);
});

test('The token is fetched on demand and a bad one is refused', async () => {
	const { fetchMock } = stubSlack();
	const token = vi.fn(async () => 'bad');
	const send = xDigestSlack(config, await tempAuditPath(), token);
	expect(token).not.toHaveBeenCalled();
	const result = await send('hello');
	expect(result).toMatchObject({ status: 'refused', code: 'credential-unavailable' });
	expect(token).toHaveBeenCalledTimes(1);
	expect(fetchMock).not.toHaveBeenCalled();
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'token-per-send',
			evidence: 'examples-cases',
			file: 'token-per-send.json'
		},
		[
			{
				name: 'malformed token is fetched once and refused before any request',
				input: { text: 'hello', tokenShape: 'bad' },
				output: {
					status: result.status,
					code: 'code' in result ? result.code : null,
					tokenCalls: token.mock.calls.length,
					fetchCalls: fetchMock.mock.calls.length
				}
			}
		]
	);
});

test('A relative audit path is refused at construction', () => {
	stubSlack();
	expect(() => xDigestSlack(config, 'audit.ndjson', async () => secretToken)).toThrow(
		new TypeError(refusedMessage)
	);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'relative-audit-path',
			evidence: 'examples-cases',
			file: 'relative-audit-path.json'
		},
		[
			{
				name: 'relative audit path throws during construction',
				input: { auditPath: 'audit.ndjson' },
				error: { name: 'TypeError', message: refusedMessage }
			}
		]
	);
});
