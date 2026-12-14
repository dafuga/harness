import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { agyTimeoutMs, resolveAgyBinary } from '../src/commands/development-tooling/factory-command/factoryRunGemini';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';

const REJECTED_091800_DIR = join(process.cwd(), 'output/ember/opus/builds/091800/Scheduled');

describe('Scheduled 091800 code-part fixes (A: transitive child action + section Escape) and agy fallback (B)', () => {
	it('accepts transitive child action forwarding (openChat via ScheduledCalendar -> ScheduledCard) and safe section onkeydown Escape on stored 091800 rejected/2', () => {
		if (!existsSync(join(REJECTED_091800_DIR, 'rejected/2'))) return;
		const plan = JSON.parse(readFileSync(join(REJECTED_091800_DIR, 'ui-wiring.json'), 'utf8'));
		const receipt = JSON.parse(readFileSync(join(REJECTED_091800_DIR, 'run-receipt.json'), 'utf8'));
		const reused = new Set<string>((receipt.reusedComponents ?? []).map((x: { path: string }) => x.path));
		const files = [
			'packages/reports/src/built/pages/HubScheduledPage.svelte',
			'packages/reports/src/built/components/ScheduledCalendar.svelte',
			'packages/reports/src/built/components/ScheduledCard.svelte'
		].map((p) => ({ path: p, content: readFileSync(join(REJECTED_091800_DIR, 'rejected/2', p), 'utf8') }));

		expect(verifyUi({ ...plan, issues: [] }, JSON.stringify({ files }), undefined, undefined, reused)).toEqual([]);

		// Unplanned forwarded prop must still be refused as Unmapped prop
		const bogusFiles = files.map((f) =>
			f.path.endsWith('HubScheduledPage.svelte')
				? {
						...f,
						content: f.content
							.replace('openChat = () => {}', 'openChat = () => {}, bogusProp = () => {}')
							.replace('openChat={openChat}', 'openChat={openChat} bogusProp={bogusProp}')
					}
				: f
		);
		const bogusIssues = verifyUi({ ...plan, issues: [] }, JSON.stringify({ files: bogusFiles }), undefined, undefined, reused);
		expect(bogusIssues.some((i) => i.includes('Unmapped prop bogusProp'))).toBe(true);

		// A planned prop of an UNRELATED component (not imported by the page or any transitive descendant) MUST still be refused
		const planWithUnrelated = {
			...plan,
			issues: [],
			bindings: [
				...plan.bindings,
				{
					kind: 'action',
					component: 'packages/reports/src/built/components/UnrelatedBanner.svelte',
					prop: 'dismissBanner',
					factory: 'DismissBanner',
					step: 'dismiss-banner',
					selector: 'button#dismiss'
				}
			]
		};
		const unrelatedFiles = [
			...files.map((f) =>
				f.path.endsWith('HubScheduledPage.svelte')
					? {
							...f,
							content: f.content
								.replace('openChat = () => {}', 'openChat = () => {}, dismissBanner = () => {}')
								.replace('openChat={openChat}', 'openChat={openChat} dismissBanner={dismissBanner}')
						}
					: f
			),
			{
				path: 'packages/reports/src/built/components/UnrelatedBanner.svelte',
				content: '<script lang="ts">let { dismissBanner = () => {} }: { dismissBanner?: () => void } = $props();</script><button id="dismiss" type="button" onclick={() => dismissBanner()}>Dismiss</button>'
			}
		];
		const unrelatedIssues = verifyUi(planWithUnrelated, JSON.stringify({ files: unrelatedFiles }), undefined, undefined, reused);
		expect(unrelatedIssues.some((i) => i.includes('HubScheduledPage.svelte') && i.includes('Unmapped prop dismissBanner'))).toBe(true);

		// Hand-written inline onclick on <section> must still be refused AND name the event
		const badHandlerFiles = files.map((f) =>
			f.path.endsWith('ScheduledCalendar.svelte')
				? { ...f, content: f.content.replace('onkeydown={handleEscape}', 'onclick={() => fetch("/x")}') }
				: f
		);
		const handlerIssues = verifyUi({ ...plan, issues: [] }, JSON.stringify({ files: badHandlerFiles }), undefined, undefined, reused);
		expect(handlerIssues.some((i) => /Unwired action or hand-written handler on section \(onclick\)/.test(i))).toBe(true);
	});

	it('resolves ~/.local/bin/agy independently of PATH and gives code-part a 10m timeout vs 4m for eye checks', () => {
		const fakeHome = mkdtempSync(join(tmpdir(), 'agy-home-'));
		try {
			expect(resolveAgyBinary(fakeHome)).toBe('agy');
			const localBinDir = join(fakeHome, '.local', 'bin');
			mkdirSync(localBinDir, { recursive: true });
			const agyPath = join(localBinDir, 'agy');
			writeFileSync(agyPath, '#!/bin/sh\necho ok\n');
			chmodSync(agyPath, 0o755);
			expect(resolveAgyBinary(fakeHome)).toBe(agyPath);
		} finally {
			rmSync(fakeHome, { recursive: true, force: true });
		}
		expect(agyTimeoutMs('code-part')).toBe(600_000);
		expect(agyTimeoutMs('test-part-and-eye-review')).toBe(240_000);
		expect(agyTimeoutMs(undefined)).toBe(240_000);
	});
});
