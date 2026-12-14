import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	deriveComponentSlotMaps,
	slotMapIssues,
	slotMapPromptSection
} from '../src/commands/development-tooling/factory-command/uiWiringSlotMap';
import { eyeReviewGuidance } from '../src/commands/development-tooling/factory-command/factoryRunUiPrompt';

const ROOT = process.cwd();

describe('component slot map derivation, validation, and prompt sharing', () => {
	it('derives Agents slot map from real Agents design HTML with no duplicate fields and tile variant by state', () => {
		const html = readFileSync(join(ROOT, 'output/alignment/_framed/Agents/Agents-desktop.html'), 'utf8');
		const design = [{ viewport: 'desktop', html }];
		const bindings = [
			{
				kind: 'field',
				component: 'packages/reports/src/built/components/AgentCard.svelte',
				selector: 'main .ny-grid',
				prop: 'agent'
			}
		];
		const maps = deriveComponentSlotMaps('HubAgentsPage', design, bindings);
		expect(maps).toHaveLength(1);
		const map = maps[0];
		expect(map.tileVariantField).toBe('agent.state');
		expect(map.slots.find((s) => s.kind === 'label')?.source).toBe('agent.name');
		expect(map.slots.find((s) => s.kind === 'title')).toMatchObject({
			source: 'agent.currentTask',
			emptyText: 'No current task'
		});
		expect(map.slots.find((s) => s.kind === 'meta')?.source).toBe('agent.state, agent.machine');
		expect(map.slots.find((s) => s.kind === 'button')?.source).toBe('fixed:Open chat');
		expect(slotMapIssues(maps, design)).toEqual([]);
	});

	it('derives Vault slot map from real Vault design HTML with safeOutcome chip, timeLabel date, and dropped description slot', () => {
		const html = readFileSync(
			join(ROOT, 'output/explorer-designs/redraw-vault-v9-014931/HubVaultPage/files/design/hubvaultpage-desktop.html'),
			'utf8'
		);
		const design = [{ viewport: 'desktop', html }];
		const bindings = [
			{
				kind: 'field',
				component: 'packages/reports/src/built/components/VaultRequestCard.svelte',
				selector: 'main .ny-grid',
				prop: 'request'
			}
		];
		const maps = deriveComponentSlotMaps('HubVaultPage', design, bindings);
		expect(maps).toHaveLength(1);
		const map = maps[0];
		expect(map.tileVariantField).toBe('request.status');
		expect(map.slots.find((s) => s.kind === 'label')?.source).toBe('request.agent');
		expect(map.slots.find((s) => s.kind === 'badge')?.source).toBe('request.status');
		expect(map.slots.find((s) => s.kind === 'title')?.source).toBe('request.taskLabel');
		expect(map.slots.find((s) => s.kind === 'chip')?.source).toBe('request.safeOutcome');
		expect(map.slots.find((s) => s.kind === 'date')).toMatchObject({
			source: 'request.requestedAt',
			formatter: 'timeLabel'
		});
		expect(map.slots.find((s) => s.kind === 'body')?.droppedReason).toContain('no description field');
		expect(slotMapIssues(maps, design)).toEqual([]);
	});

	it('rejects duplicate fields in a card, unmapped slots, and missing tileVariantField', () => {
		const design = [{ viewport: 'desktop', html: '<main><article class="ny-tile ny-tile--first"><h2>A</h2></article></main>' }];
		const issues = slotMapIssues(
			[
				{
					component: 'packages/reports/src/built/components/AgentCard.svelte',
					containerSelector: 'article.ny-tile',
					slots: [
						{ selector: 'p.a', kind: 'label', source: 'agent.name' },
						{ selector: 'h2.b', kind: 'title', source: 'agent.name' },
						{ selector: 'p.c', kind: 'body' }
					]
				}
			],
			design
		);
		expect(issues.some((i) => i.includes('more than once'))).toBe(true);
		expect(issues.some((i) => i.includes('droppedReason'))).toBe(true);
		expect(issues.some((i) => i.includes('tileVariantField'))).toBe(true);
	});

	it('shares the exact slot map and form-not-titles rule in eyeReviewGuidance', () => {
		const slotMaps = [
			{
				component: 'packages/reports/src/built/components/AgentCard.svelte',
				containerSelector: 'article.ny-tile',
				tileVariantField: 'agent.state',
				slots: [{ selector: 'h2.ny-q', kind: 'title' as const, source: 'agent.currentTask', emptyText: 'No current task' }]
			}
		];
		const prompt = eyeReviewGuidance('test-part-and-eye-review', {
			approvedPlan: { uiWiring: { slotMaps } }
		});
		expect(prompt).toContain('NOT the exact sample titles');
		expect(prompt).toContain(slotMapPromptSection(slotMaps));
		expect(eyeReviewGuidance('code-part', {})).toBe('');
	});
});
