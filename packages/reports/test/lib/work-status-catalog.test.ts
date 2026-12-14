import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { appStyleTokensConfig } from '../../src/configs/shared-primitives/appStyleTokensConfig';
import {
	resolveWorkStatus,
	STATUS_PILL_TONES,
	WORK_STATUS_CATALOG,
	WORK_STATUS_IDS,
	workStatusPill
} from '../../src/lib/projects-sessions/hub-home/workStatusCatalog';

const REPORTS_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const PAGE_FILES = [
	'src/built/pages/HubTasksPage.svelte',
	'src/built/pages/HubScheduledPage.svelte',
	'src/built/pages/HubHomePage.svelte',
	'src/built/pages/HubProjectsPage.svelte',
	'src/built/pages/HubProjectDetailPage.svelte',
	'src/built/pages/HubTaskDetailPage.svelte',
	'src/components/projects-sessions/hub-home/hubHomeStatusText.ts'
];

function findUnlistedPageStatuses(source: string, fileLabel: string): string[] {
	const violations: string[] = [];
	const knownIds = new Set<string>(WORK_STATUS_IDS);
	for (const match of source.matchAll(/workStatusPill\(\s*['"]([^'"]+)['"]\s*\)/g)) {
		if (!knownIds.has(match[1])) violations.push(`${fileLabel}: unlisted workStatusPill('${match[1]}')`);
	}
	for (const match of source.matchAll(/WORK_STATUS_CATALOG(?:\[['"]([^'"]+)['"]\]|\.([a-z0-9_]+))/g)) {
		const id = match[1] ?? match[2];
		if (id && !knownIds.has(id)) violations.push(`${fileLabel}: unlisted WORK_STATUS_CATALOG.${id}`);
	}
	for (const match of source.matchAll(/data-tone\s*=\s*['"]([^'"{}]+)['"]/g)) {
		if (!STATUS_PILL_TONES.has(match[1] as never)) {
			violations.push(`${fileLabel}: unlisted StatusPill tone "${match[1]}"`);
		}
	}
	return violations;
}

describe('workStatusCatalog', () => {
	test('defines all 8 required task and run statuses with StatusPill tones', () => {
		expect([...WORK_STATUS_IDS].sort()).toEqual([
			'blocked',
			'done',
			'failed',
			'no_result',
			'not_started',
			'queued',
			'running',
			'waiting'
		]);
		for (const id of WORK_STATUS_IDS) {
			const entry = WORK_STATUS_CATALOG[id];
			expect(entry.label.trim().length).toBeGreaterThan(0);
			expect(STATUS_PILL_TONES.has(entry.tone)).toBe(true);
			expect(workStatusPill(id)).toEqual({ label: entry.label, tone: entry.tone });
		}
		expect(resolveWorkStatus('not started')?.id).toBe('not_started');
		expect(resolveWorkStatus('no result')?.id).toBe('no_result');
		expect(resolveWorkStatus('completed')?.id).toBe('done');
		expect(resolveWorkStatus('unlisted_status')).toBeNull();
	});

	test('uses ONLY colours declared in Styles -> Colors (appStyleTokensConfig + app-tokens.css)', () => {
		const allowedTokens = new Set<string>();
		for (const role of appStyleTokensConfig.roles.Colors) {
			allowedTokens.add(role.base);
			if ('tokens' in role && Array.isArray(role.tokens)) {
				for (const token of role.tokens) allowedTokens.add(token);
			}
		}
		const css = readFileSync(resolve(REPORTS_ROOT, 'src/lib/styles/app-tokens.css'), 'utf8');
		for (const entry of Object.values(WORK_STATUS_CATALOG)) {
			for (const token of [entry.color, entry.soft, entry.line, entry.ink]) {
				expect(allowedTokens.has(token), `token ${token} missing from appStyleTokensConfig.roles.Colors`).toBe(true);
				expect(css.includes(`${token}:`), `token ${token} missing from app-tokens.css`).toBe(true);
			}
		}
	});

	test('no Tasks, Scheduled, Home, or project page uses an unlisted status or tone (planted violation caught)', () => {
		const offenders: string[] = [];
		for (const rel of PAGE_FILES) {
			const full = resolve(REPORTS_ROOT, rel);
			if (!existsSync(full)) continue;
			offenders.push(...findUnlistedPageStatuses(readFileSync(full, 'utf8'), rel));
		}
		expect(offenders).toEqual([]);

		const planted = `
			const a = workStatusPill('mystery_state');
			const b = WORK_STATUS_CATALOG.invented_status;
			const c = '<span data-tone="purple">Bad</span>';
		`;
		expect(findUnlistedPageStatuses(planted, 'PlantedPage.svelte')).toEqual([
			"PlantedPage.svelte: unlisted workStatusPill('mystery_state')",
			'PlantedPage.svelte: unlisted WORK_STATUS_CATALOG.invented_status',
			'PlantedPage.svelte: unlisted StatusPill tone "purple"'
		]);
	});
});
