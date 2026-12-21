import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import type * as VaultFactoryModule from '../../src/lib/projects-sessions/hub-home/VaultFactory';

const calls = vi.hoisted(() => [] as unknown[][]);
vi.mock('../../src/lib/projects-sessions/hub-home/VaultFactory', async (importOriginal) => {
	const real = await importOriginal<typeof VaultFactoryModule>();
	return {
		...real,
		VaultFactory: (...args: Parameters<typeof real.VaultFactory>) => {
			calls.push(args);
			return real.VaultFactory(...args);
		}
	};
});

import VaultPage from '../../src/components/projects-sessions/hub-home/VaultPage.svelte';
import { decisionBody } from '../../src/components/projects-sessions/hub-home/VaultPage';

const now = 1_800_000_000_000;
const id = '11111111-1111-4111-8111-111111111111';
const base = { paired: true, authorized: true, verifiedDevice: true, now, onDecision: () => {} };
const request = (overrides: Record<string, unknown>) => ({
	id,
	who: 'Runner A',
	what: 'Approve cloud pairing',
	code: '482910',
	expiresAt: now + 45_000,
	status: 'waiting',
	...overrides
});

test('VaultPage calls VaultFactory with the trimmed decision fields and feeds decisionReady', () => {
	calls.length = 0;
	const body = render(VaultPage, {
		props: { ...base, activeRequest: request({ code: ' 482910 ' }) }
	}).body;
	expect(calls).toContainEqual(['approve', { id, code: '482910', expiresAt: now + 45_000 }, now]);
	expect(body).not.toMatch(/disabled=""[^>]*>\s*Approve/);
	expect(body).not.toMatch(/disabled=""[^>]*>\s*Deny/);
});

test('VaultPage keeps Approve and Deny disabled when VaultFactory rejects the request', () => {
	const body = render(VaultPage, {
		props: { ...base, activeRequest: request({ id: 'req-synthetic-1' }) }
	}).body;
	expect(body).toMatch(/disabled=""[^>]*>\s*Approve/);
	expect(body).toMatch(/disabled=""[^>]*>\s*Deny/);
});

test('decisionBody projects only the fields VaultFactory accepts', () => {
	expect(decisionBody({ ...request({}), secret: 'LEAK' } as never)).toEqual({
		id,
		code: '482910',
		expiresAt: now + 45_000
	});
});
