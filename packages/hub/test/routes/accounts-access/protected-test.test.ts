import { expect, test, vi } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import { protectedTestScope } from '../../../src/lib/factories/protectedTestScope';
import { serveTestGrant } from '../../../src/lib/factories/serveTestGrant';
const id = 'a'.repeat(32);
function call(path: string, bearer: string) {
	return new Request(
		'https://dafuga-harness.pages.dev/api/protected-browser?path=' +
			encodeURIComponent('test/' + id + '/' + path),
		{
			method: 'POST',
			body: '{}',
			headers: { authorization: 'Bearer ' + bearer, 'Content-Type': 'application/json' }
		}
	);
}
test('a provisioned test identity cannot be claimed twice or outlive its lease', async () => {
	const db = new DatabaseSync(':memory:');
	try {
		db.exec(readFileSync('db/migrations/0012-protected-test.sql', 'utf8'));
		const settings = {
			HARNESS_SESSION_SECRET: 's'.repeat(50),
			BROWSER_SIGNING_KEY: 'unused',
			DB: {
				prepare: (sql: string) => ({
					bind: (...params: string[]) => ({ first: async () => db.prepare(sql).get(...params) })
				})
			}
		};
		const proof = randomBytes(32).toString('base64url');
		const login = () => protectedTestScope(call('login', proof), settings);
		expect((await login()).status).toBe(403);
		db.prepare('INSERT INTO protected_test_sessions(run,verifier,deadline) VALUES (?,?,?)').run(
			id,
			createHash('sha256').update(proof).digest('base64url'),
			Date.now() + 60000
		);
		const response = await login();
		expect(response.status).toBe(200);
		const data = await response.json();
		if (
			!data ||
			typeof data !== 'object' ||
			!('credential' in data) ||
			typeof data.credential !== 'string'
		)
			throw new Error('Missing test session credential');
		const { credential } = data;
		expect((await login()).status).toBe(403);
		expect((await protectedTestScope(call('open', proof), settings)).status).toBe(401);
		expect((await protectedTestScope(call('unlisted', credential), settings)).status).toBe(403);
		db.exec('UPDATE protected_test_sessions SET deadline=0');
		expect((await protectedTestScope(call('open', credential), settings)).status).toBe(401);
	} finally {
		db.close();
	}
});
test('TEST cloud traffic never selects the personal database', async () => {
	const prepare = vi.fn();
	const request = call('open', 'test');
	request.headers.set('X-Harness-Profile-Test', id);
	const env = {
		HARNESS_ENVIRONMENT: 'local' as const,
		TRACKER_ENV: 'test',
		CLOUD_GRANTS: { prepare }
	};
	expect((await serveTestGrant({ request, platform: { env } })).status).toBe(403);
	expect(prepare).not.toHaveBeenCalled();
});
