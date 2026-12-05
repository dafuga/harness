import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { retryTrackerModel } from '../../../src/utils/agents-providers/retryTrackerModel';
import { redirectTrackerRung } from '../../../src/utils/agents-providers/redirectTrackerRung';
import { quotaHost, quotaNode } from '../../support/trackerQuotaPauseFixture';
import { withTempDir } from '../../support/temporary';

// The preview checks expiry against the real clock, so the window starts now. That is after the old
// 27 November window, so without the preference these launches pick Codex.
const start = Date.now();
const hours = (count: number) => new Date(start + count * 3_600_000).toISOString();
const prefer = { provider: 'claude', until: hours(2) };
const longer = { provider: 'claude', until: hours(4) };
const named = 'gpt-6.1-terra:medium';
const codex = { cli: 'codex', model: 'gpt-6.1-terra' };
const claude = { cli: 'claude', model: 'claude-sonnet-5-5' };

function addItem(host: ReturnType<typeof quotaHost>, model?: string) {
	host.runtime.store.appendLocal({
		itemId: 'named00001',
		fields: {
			title: 'Add the synthetic export view',
			kind: 'task',
			status: 'open',
			project: 'Harness',
			computer: quotaNode,
			...(model && { model })
		}
	});
}

function withHost(run: (host: ReturnType<typeof quotaHost>) => Promise<void>) {
	return withTempDir('hnt-prefer-named-', async (root) => {
		const host = quotaHost(root);
		host.clock.now = start;
		try {
			await run(host);
		} finally {
			host.database.close();
		}
	});
}

async function launchedRun(host: ReturnType<typeof quotaHost>, body: Record<string, string>) {
	expect((await host.api('POST', '/items/named00001/launch', body)).status).toBe(200);
	await host.tick();
	return host.database.prepare('SELECT cli, model FROM runs').all();
}

async function preview(host: ReturnType<typeof quotaHost>) {
	const reply = await host.api('GET', '/items/named00001/pick');
	return (reply.body as { model: string }).model;
}

test('a Codex model named on the launch wins over the preference', () =>
	withHost(async (host) => {
		await host.api('POST', '/autolaunch/prefer', prefer);
		addItem(host);
		host.clock.now += 60_000;
		expect(await launchedRun(host, { model: named })).toEqual([expect.objectContaining(codex)]);
		expect(await preview(host)).toBe(codex.model);
	}));

test('the quota host ignores the Codex quota cached by this computer', () =>
	withTempDir('hnt-prefer-computer-', async (computer) => {
		const cache = join(computer, '.cache', 'harness', 'tracker-quota');
		mkdirSync(cache, { recursive: true, mode: 0o700 });
		const spent = { at: start, usedPercent: 100, creditsBalance: '0', resetsAt: hours(48) };
		writeFileSync(join(cache, 'codex-rate-limits.json'), JSON.stringify(spent), { mode: 0o600 });
		vi.stubEnv('HOME', computer);
		await withHost(async (host) => {
			addItem(host);
			expect(await launchedRun(host, { model: named })).toEqual([expect.objectContaining(codex)]);
		});
	}));

test('a Codex model saved before the preference is still replaced', () =>
	withHost(async (host) => {
		addItem(host, named);
		host.clock.now += 60_000;
		await host.api('POST', '/autolaunch/prefer', prefer);
		expect(await preview(host)).toBe(claude.model);
		expect(await launchedRun(host, {})).toEqual([expect.objectContaining(claude)]);
	}));

test('extending the preference keeps a model named while it was on', () =>
	withHost(async (host) => {
		await host.api('POST', '/autolaunch/prefer', prefer);
		host.clock.now += 60_000;
		addItem(host, named);
		host.clock.now += 60_000;
		await host.api('POST', '/autolaunch/prefer', longer);
		expect(await preview(host)).toBe(codex.model);
		expect(await launchedRun(host, {})).toEqual([expect.objectContaining(codex)]);
	}));

const item = { title: 'Add the synthetic export view', model: named, modelNamedAt: start + 1 };
const selection = {
	now: start + 2,
	claudePreferredUntil: prefer.until,
	claudePreferredSince: start
};
const run = { rung: 'terra', cli: 'codex', model: codex.model, effort: 'medium', pinned: true };

test.each([
	['named while the preference is on', item, codex.model],
	['saved before the preference', { ...item, modelNamedAt: start - 1 }, claude.model],
	['no longer named on the item', { ...item, model: undefined }, claude.model]
])('retries and handoffs of a pinned Codex run: %s', (_name, subject, expected) => {
	expect(retryTrackerModel(subject, run, selection).model).toBe(expected);
	expect(redirectTrackerRung(subject, run, selection)?.rung.model ?? run.model).toBe(expected);
});

test('naming one Codex model does not keep a different earlier one', () => {
	const other = { ...run, rung: 'sol', model: 'gpt-6.2-sol' };
	expect(redirectTrackerRung(item, other, selection)?.rung.cli).toBe('claude');
	// A retry follows the item's current pin, never the failed attempt's model.
	expect(retryTrackerModel(item, other, selection).model).toBe(codex.model);
});
