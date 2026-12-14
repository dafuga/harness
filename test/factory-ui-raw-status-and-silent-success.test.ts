import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { describe, expect, it } from 'vitest';
import { statusLabel } from '../packages/reports/src/helpers/strings/humanize';
import { auditRenderedDomIssues } from '../src/commands/development-tooling/factory-command/factoryRunUiEyeChecks';
import type { RenderedDomSnapshot } from '../src/commands/development-tooling/factory-command/factoryRunUiEyeChecks.types';
import { executeStateReach } from '../src/commands/development-tooling/factory-command/factoryRunUiStateReach';
import { buildInstructions } from '../src/commands/development-tooling/factory-command/uiWiringRunPrompts';
import { CARD_MAPPERS } from '../src/commands/development-tooling/factory-command/uiWiringSlotMapCards';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';

const ROOT = process.cwd();

function baseSnap(statusLabelLeaves: Array<{ el: string; text: string }>): RenderedDomSnapshot {
	return {
		isShell: false,
		viewport: { width: 1440, height: 900 },
		rootText: statusLabelLeaves.map((l) => l.text).join(' '),
		rootRect: { top: 0, left: 0, right: 1440, bottom: 900, width: 1440, height: 900 },
		firstContentTop: 64,
		h1s: [{ text: 'Tasks', visible: true }],
		headings: [{ tag: 'H1', text: 'Tasks', visible: true }],
		cards: [],
		looseIconsOrButtons: 0,
		countLabels: [],
		visibleItemCount: 1,
		sectionTexts: [],
		clippedTexts: [],
		activeNavItems: [],
		statusLabelLeaves
	};
}

function makeMockReachPage(beforeText: string, afterText: string): Page {
	let clicked = false;
	const page = {
		evaluate: async (fn: unknown) => {
			const src = String(fn);
			if (src.includes('__harnessActionLog')) {
				return {
					log: [{ prop: 'sendChiefMessage', args: [{ id: 'msg-1', text: 'Check the release status' }], argTypes: ['Object'] }],
					unstubbed: []
				};
			}
			if (src.includes('innerText') && src.includes('textContent') && !src.includes('querySelectorAll')) {
				return clicked ? afterText : beforeText;
			}
			if (src.includes('dispatchEvent') && src.includes('fillValue')) {
				return { ok: true };
			}
			if (src.includes('__harnessActionCalls') && src.includes('aria-checked')) {
				return clicked ? 'snap-after' : 'snap-before';
			}
			if (src.includes('target.click()') || src.includes('clickableSel')) {
				clicked = true;
				return { ok: true };
			}
			return { ok: true };
		},
		waitForTimeout: async () => {}
	};
	return page as unknown as Page;
}

describe('statusLabel helper, raw status eye check, and silent-success reach check', () => {
	it('formats raw status strings with first letter capital and no underscores', () => {
		expect(statusLabel('running')).toBe('Running');
		expect(statusLabel('blocked')).toBe('Blocked');
		expect(statusLabel('active')).toBe('Active');
		expect(statusLabel('upcoming')).toBe('Upcoming');
		expect(statusLabel('in_progress')).toBe('In progress');
		expect(statusLabel('needs_you')).toBe('Needs you');
		expect(statusLabel('due_soon')).toBe('Due soon');
		expect(statusLabel('')).toBe('');
		expect(statusLabel(null)).toBe('');
		expect(statusLabel(undefined)).toBe('');
	});

	it('allows importing statusLabel from $reports/helpers/strings/humanize in verifyUi and advertises both rules in buildInstructions', () => {
		const cardPath = 'packages/reports/src/built/components/TaskCard.svelte';
		const plan = {
			version: 1 as const,
			target: 'TaskCard',
			kind: 'component' as const,
			inventory: [],
			bindings: [
				{
					kind: 'field' as const,
					label: 'task',
					selector: 'article',
					component: cardPath,
					prop: 'task',
					factory: 'ReadTasks',
					step: 'read',
					port: 'out',
					module: cardPath,
					moduleSha256: null,
					definitionSha256: null
				}
			],
			components: [
				{ component: cardPath, actions: [], fields: ['task -> ReadTasks.read'], missingFactories: [] }
			],
			states: [{ name: 'populated', when: 'Loaded', shows: 'Task card' }],
			issues: []
		};
		const prompt = buildInstructions(plan, false);
		expect(prompt).toContain("import { statusLabel } from '$reports/helpers/strings/humanize'");
		expect(prompt).toContain('WRITING ACTIONS (NO SILENT SUCCESS)');
		expect(prompt).toContain('running');
		expect(prompt).toContain('succeeded');
		expect(prompt).toContain('failed');

		const cardSrc = `<script lang="ts">
import { statusLabel } from '$reports/helpers/strings/humanize';
let { task = {} }: { task?: { title?: string; status?: string } } = $props();
</script>
<article data-field="task">
  <h2>{task.title}</h2>
  {#if task.status}<span class="pill">{statusLabel(task.status)}</span>{/if}
</article>`;
		expect(verifyUi(plan, JSON.stringify({ files: [{ path: cardPath, content: cardSrc }] }))).toEqual([]);
	});

	it('063441/Tasks regression: refuses raw lowercase/underscore task statuses, passes formatted labels, ignores free text and Explorer state specs', () => {
		const wiringPath = join(ROOT, 'output/ember/opus/builds/063441/Tasks/ui-wiring.json');
		const fixtureProps = existsSync(wiringPath)
			? (JSON.parse(readFileSync(wiringPath, 'utf8')).states.find((s: { name: string }) => s.name === 'populated')
					?.fixtureProps?.['packages/reports/src/built/pages/HubTasksPage.svelte'] ?? {
					tasks: [{ id: 't1', title: 'Ship', status: 'running' }, { id: 't2', title: 'Fix', status: 'blocked' }, { id: 't3', title: 'Build', status: 'in_progress' }]
				})
			: { tasks: [{ id: 't1', title: 'Ship', status: 'running' }, { id: 't2', title: 'Fix', status: 'blocked' }, { id: 't3', title: 'Build', status: 'in_progress' }] };

		// Raw lowercase & underscore (including CSS-capitalized In_progress) MUST fail
		const bad = auditRenderedDomIssues(
			baseSnap([
				{ el: '<span>', text: 'running' },
				{ el: '<span>', text: 'blocked' },
				{ el: '<span>', text: 'In_progress' }
			]),
			{ expectedSections: [], state: 'populated', fixtureProps: { ...fixtureProps, extra: { status: 'in_progress' } } }
		);
		expect(bad.some((i) => i.includes('Raw status word "running"') && i.includes('expected "Running"'))).toBe(true);
		expect(bad.some((i) => i.includes('Raw status word "blocked"') && i.includes('expected "Blocked"'))).toBe(true);
		expect(bad.some((i) => i.includes('Raw status word "In_progress"') && i.includes('expected "In progress"'))).toBe(true);

		// Properly formatted labels MUST pass
		const good = auditRenderedDomIssues(
			baseSnap([
				{ el: '<span>', text: 'Running' },
				{ el: '<span>', text: 'Blocked' },
				{ el: '<span>', text: 'In progress' }
			]),
			{ expectedSections: [], state: 'populated', fixtureProps }
		);
		expect(good.filter((i) => i.includes('Raw status word'))).toEqual([]);

		// Explorer state-spec names (part.states[].state = "populated") MUST NOT trigger false alarms
		const explorer = auditRenderedDomIssues(
			baseSnap([{ el: '<td>', text: 'populated' }, { el: '<td>', text: 'empty' }]),
			{
				expectedSections: [],
				state: 'populated',
				fixtureProps: { part: { states: [{ state: 'populated' }, { state: 'empty' }] } }
			}
		);
		expect(explorer.filter((i) => i.includes('Raw status word'))).toEqual([]);
	});

	it('065206/Reminders regression: refuses raw receiptState ("active", "upcoming", "due_soon") and passes formatted pills', () => {
		const wiringPath = join(ROOT, 'output/ember/opus/builds/065206/Reminders/ui-wiring.json');
		const fixtureProps = existsSync(wiringPath)
			? (JSON.parse(readFileSync(wiringPath, 'utf8')).states.find((s: { name: string }) => s.name === 'populated')
					?.fixtureProps?.['packages/reports/src/built/pages/HubRemindersPage.svelte'] ?? {
					reminders: [{ id: 'r1', receiptState: 'active' }, { id: 'r2', receiptState: 'upcoming' }]
				})
			: { reminders: [{ id: 'r1', receiptState: 'active' }, { id: 'r2', receiptState: 'upcoming' }] };

		const bad = auditRenderedDomIssues(
			baseSnap([
				{ el: '<span.pill>', text: 'active' },
				{ el: '<span.pill>', text: 'upcoming' }
			]),
			{ expectedSections: [], state: 'populated', fixtureProps }
		);
		expect(bad.some((i) => i.includes('Raw status word "active"') && i.includes('expected "Active"'))).toBe(true);
		expect(bad.some((i) => i.includes('Raw status word "upcoming"') && i.includes('expected "Upcoming"'))).toBe(true);

		const good = auditRenderedDomIssues(
			baseSnap([
				{ el: '<span.pill>', text: 'Active' },
				{ el: '<span.pill>', text: 'Upcoming' }
			]),
			{ expectedSections: [], state: 'populated', fixtureProps }
		);
		expect(good.filter((i) => i.includes('Raw status word'))).toEqual([]);
	});

	it('063828/ChiefOfStaffWidget regression: refuses silent success in sent/saved/answered states when visible text is unchanged, passes when confirmation is shown', async () => {
		const reach = {
			clicks: [
				{ selector: 'textarea.cos-composer-input', fill: 'Check the release status' },
				{ selector: 'button.cos-send-btn' }
			],
			action: { prop: 'sendChiefMessage', outcome: 'resolves' as const },
			expectedActionCalls: 1
		};
		await expect(
			executeStateReach(makeMockReachPage('Chief of Staff Send', 'Chief of Staff Send'), 'ChiefOfStaffWidget', 'sent', reach)
		).rejects.toThrow(/sent: silent success — visible text did not change/);
		await expect(
			executeStateReach(makeMockReachPage('Settings Save', 'Settings Save'), 'Settings', 'saved', reach)
		).rejects.toThrow(/saved: silent success — visible text did not change/);
		await expect(
			executeStateReach(makeMockReachPage('Question Submit', 'Question Submit'), 'HubNeedsYouAnswerPage', 'answered', reach)
		).rejects.toThrow(/answered: silent success — visible text did not change/);

		const visiblePage = makeMockReachPage(
			'Chief of Staff Send',
			'Chief of Staff Check the release status Message sent Send'
		);
		await expect(executeStateReach(visiblePage, 'ChiefOfStaffWidget', 'sent', reach)).resolves.toBeUndefined();
	});

	it('061315/Settings/resume-062329 regression: catches lowercase "online"/"offline" in status-badge pill even when derived from boolean computers[].online', () => {
		const settingsFixture = {
			computers: [{ hostId: 'host-1', name: 'Studio Mac', online: true }]
		};
		const bad = auditRenderedDomIssues(
			baseSnap([
				{ el: '<span.status-badge>', text: 'online' },
				{ el: '<span.status-badge>', text: 'offline' },
				{ el: '<span.name>', text: 'Studio Mac' }
			]),
			{ expectedSections: [], state: 'populated', fixtureProps: settingsFixture }
		);
		expect(bad.some((i) => i.includes('Raw status word "online"') && i.includes('expected "Online"'))).toBe(true);
		expect(bad.some((i) => i.includes('Raw status word "offline"') && i.includes('expected "Offline"'))).toBe(true);

		const good = auditRenderedDomIssues(
			baseSnap([
				{ el: '<span.status-badge>', text: 'Online' },
				{ el: '<span.name>', text: 'Studio Mac' }
			]),
			{ expectedSections: [], state: 'populated', fixtureProps: settingsFixture }
		);
		expect(good.filter((i) => i.includes('Raw status word'))).toEqual([]);
	});

	it('085750/Projects regression: refuses placeholder descriptions ("Project initials", "Image", "Avatar", "Title here", "Lorem ...") and removes literal emptyText from ProjectCard slot map', () => {
		const snap = {
			...baseSnap([]),
			placeholderTextLeaves: [
				{ el: '<span.preview-caption>', text: 'Project initials' },
				{ el: '<div.thumb>', text: 'Image' },
				{ el: '<span.user>', text: 'Avatar' },
				{ el: '<h2.title>', text: 'Title here' },
				{ el: '<p.body>', text: 'Lorem ipsum dolor sit amet' }
			]
		};
		const bad = auditRenderedDomIssues(snap, { expectedSections: [] });
		expect(bad.some((i) => i.includes('Placeholder description text "Project initials"'))).toBe(true);
		expect(bad.some((i) => i.includes('Placeholder description text "Image"'))).toBe(true);
		expect(bad.some((i) => i.includes('Placeholder description text "Avatar"'))).toBe(true);
		expect(bad.some((i) => i.includes('Placeholder description text "Title here"'))).toBe(true);

		const loremSnap = {
			...baseSnap([]),
			placeholderTextLeaves: [{ el: '<p.body>', text: 'Lorem ipsum dolor sit amet' }]
		};
		expect(auditRenderedDomIssues(loremSnap, { expectedSections: [] }).some((i) => i.includes('Lorem ipsum'))).toBe(true);

		const cleanSnap = {
			...baseSnap([]),
			placeholderTextLeaves: [
				{ el: '<span.preview-caption>', text: 'BH' },
				{ el: '<h2.title>', text: 'Beta Hub' }
			]
		};
		expect(auditRenderedDomIssues(cleanSnap, { expectedSections: [] }).filter((i) => i.includes('Placeholder description'))).toEqual([]);

		// Source fix: ProjectCard preview slot map must NOT declare emptyText: "Project initials"
		const previewSlot = CARD_MAPPERS.ProjectCard.map({
			selector: '.preview-caption',
			tag: 'span',
			cls: 'preview-caption',
			text: 'No screenshot yet'
		});
		expect(previewSlot.kind).toBe('preview');
		expect(previewSlot.emptyText).toBeUndefined();
		expect(previewSlot.label).toContain('2-letter initials');
	});
});
