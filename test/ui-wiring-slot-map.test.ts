import { describe, expect, it } from 'vitest';
import {
	componentSlotMapSchema,
	deriveComponentSlotMaps,
	slotMapIssues,
	slotMapPromptSection
} from '../src/commands/development-tooling/factory-command/uiWiringSlotMap';
import { eyeReviewGuidance } from '../src/commands/development-tooling/factory-command/factoryRunUiPrompt';

const AGENTS_DESIGN_HTML = `<main><ul class="ny-grid"><li><article class="hx-card ny-tile ny-tile--first"><div class="ny-tile-head"><span class="ny-glyph ny-glyph--mark"><svg></svg></span><div class="ny-meta"><p class="ny-project"><span class="ny-chief-short">Chief</span><span class="ny-chief-full">Chief of Staff</span></p><p class="ny-kind">Available</p></div></div><h2 class="ny-q">Triage requests</h2><button id="pg-open-chat" aria-label="Open chat" class="ny-review" type="button">Open chat</button></article></li></ul></main>`;

const VAULT_DESIGN_HTML = `<main><ul class="ny-grid"><li class="ny-card"><div class="ny-card-top"><span class="ny-agent"><span class="ny-agent-dot" aria-hidden="true"></span>Inbox Triage Agent</span><span class="ny-badge ny-badge--pending">Pending</span></div><h2 class="ny-card-title">Access billing mailbox for Q4 receipts</h2><p class="ny-card-scope">Read-only access to invoices.</p><div class="ny-card-meta"><span class="ny-scope-chip">Mail · Read-only</span><span>2 min ago</span></div></li></ul></main>`;

describe('component slot map derivation, validation, and prompt sharing', () => {
	it('derives Agents slot map from real Agents design HTML with no duplicate fields and tile variant by state', () => {
		const design = [{ viewport: 'desktop', html: AGENTS_DESIGN_HTML }];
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
		expect(map.slots.find((s) => s.kind === 'meta')?.source).toBe('agent.state · agent.machine');
		expect(map.slots.find((s) => s.kind === 'button')?.source).toBe('fixed:Open chat');
		expect(slotMapIssues(maps, design)).toEqual([]);
	});

	it('derives Vault slot map from real Vault design HTML with safeOutcome chip, timeLabel date, and dropped description slot', () => {
		const design = [{ viewport: 'desktop', html: VAULT_DESIGN_HTML }];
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
		expect(map.slots.find((s) => s.kind === 'chip')).toMatchObject({
			source: 'request.safeOutcome'
		});
		expect(map.slots.find((s) => s.kind === 'chip')?.emptyText).toBeUndefined();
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
		expect(prompt).toContain('min-width: 0');
		expect(prompt).toContain('flex-wrap: wrap');
		expect(prompt).toContain('{" · "}');
		expect(prompt).toContain('12px');
		expect(prompt).toContain('NEVER a two-way ternary');
		expect(prompt).toContain(slotMapPromptSection(slotMaps));
		expect(eyeReviewGuidance('code-part', {})).toBe('');
	});

	it('refuses date slots whose visible label disagrees with the bound field (e.g. Updated -> createdAt)', () => {
		const bad = slotMapIssues(
			[
				{
					component: 'packages/reports/src/built/components/ProjectCard.svelte',
					containerSelector: 'article.project-card',
					slots: [
						{ selector: 'dl .meta-row[data-label="Updated"] dd', kind: 'date', label: 'Updated', source: 'project.createdAt', formatter: 'timeLabel' },
						{ selector: 'dl .meta-row[data-label="Due"] dd', kind: 'date', source: 'run.createdAt', formatter: 'timeLabel' },
						{ selector: 'dl .meta-row[data-label="Last run"] dd', kind: 'date', source: 'run.updatedAt', formatter: 'timeLabel' }
					]
				}
			],
			[{ viewport: 'desktop', html: '<main><article class="project-card"></article></main>' }]
		);
		expect(bad.some((i) => i.includes('"Updated"') && i.includes('project.createdAt'))).toBe(true);
		expect(bad.some((i) => i.includes('"Due"') && i.includes('run.createdAt'))).toBe(true);
		expect(bad.some((i) => i.includes('"Last run"') && i.includes('run.updatedAt'))).toBe(true);

		const good = slotMapIssues(
			[
				{
					component: 'packages/reports/src/built/components/ProjectCard.svelte',
					containerSelector: 'article.project-card',
					slots: [
						{ selector: 'dl .meta-row[data-label="Created"] dd', kind: 'date', label: 'Created', source: 'project.createdAt', formatter: 'timeLabel' },
						{ selector: 'dl .meta-row[data-label="Due"] dd', kind: 'date', source: 'run.dueAt', formatter: 'timeLabel' },
						{ selector: 'dl .meta-row[data-label="Last run"] dd', kind: 'date', source: 'run.lastRunAt', formatter: 'timeLabel' }
					]
				}
			],
			[{ viewport: 'desktop', html: '<main><article class="project-card"></article></main>' }]
		);
		expect(good).toEqual([]);
	});

	it('derives Explorer breadcrumb slotMaps (projectName + current partCrumb) and generic field slotMaps for non-card components', () => {
		const design = [{ viewport: 'desktop', html: '<main><nav class="ex-crumb"><a href="/projects">Projects</a><a>Project</a></nav></main>' }];
		const partsMaps = deriveComponentSlotMaps('ProjectParts', design, [
			{ kind: 'route', component: 'packages/reports/src/built/pages/ProjectParts.svelte', selector: 'nav.ex-crumb a:nth-of-type(2)', prop: 'project' },
			{ kind: 'field', component: 'packages/reports/src/built/pages/ProjectParts.svelte', selector: 'section#pages', prop: 'overview' }
		]);
		expect(partsMaps).toHaveLength(1);
		expect(partsMaps[0].containerSelector).toBe('nav.ex-crumb');
		expect(partsMaps[0].slots[0]).toMatchObject({
			selector: 'nav.ex-crumb a:nth-of-type(2)',
			source: 'overview.projectName',
			emptyText: 'Project'
		});

		const detailMaps = deriveComponentSlotMaps('ProjectComponentDetail', design, [
			{ kind: 'route', component: 'packages/reports/src/built/pages/ProjectComponentDetail.svelte', selector: 'nav.ex-crumb a:nth-of-type(2)', prop: 'project' },
			{ kind: 'route', component: 'packages/reports/src/built/pages/ProjectComponentDetail.svelte', selector: 'nav.ex-crumb a:nth-of-type(5)', prop: 'partCrumb' },
			{ kind: 'field', component: 'packages/reports/src/built/pages/ProjectComponentDetail.svelte', selector: 'main', prop: 'part' }
		]);
		expect(detailMaps[0].slots).toHaveLength(6);
		expect(detailMaps[0].slots[0].source).toBe('part.projectName');
		expect(detailMaps[0].slots[1]).toMatchObject({
			selector: 'nav.ex-crumb span[aria-current="page"]',
			source: 'part.title',
			emptyText: 'Part'
		});
		expect(detailMaps[0].slots[1].label).toContain('aria-current="page"');
		expect(detailMaps[0].slots[2].droppedReason).toContain('ExplorerCaptureGallery');
		expect(detailMaps[0].slots[3].source).toBe('part.gallery[0].url');

		const cosMaps = deriveComponentSlotMaps('ChiefOfStaffWidget', design, [
			{ kind: 'field', component: 'packages/reports/src/built/components/ChiefOfStaffWidget.svelte', selector: 'div.cos-messages', prop: 'messages' },
			{ kind: 'field', component: 'packages/reports/src/built/components/ChiefOfStaffWidget.svelte', selector: 'textarea.cos-composer-input', prop: 'draft' }
		]);
		expect(cosMaps).toHaveLength(1);
		expect(cosMaps[0].slots.map((s) => s.source)).toEqual(['messages', 'draft']);
		expect(slotMapIssues(cosMaps, design)).toEqual([]);

		const fullCos = deriveComponentSlotMaps('ChiefOfStaffWidget', design, [
			{ kind: 'field', component: 'packages/reports/src/built/components/ChiefOfStaffWidget.svelte', selector: 'span.cos-widget-status', prop: 'computers' },
			{ kind: 'field', component: 'packages/reports/src/built/components/ChiefOfStaffWidget.svelte', selector: 'div.cos-messages', prop: 'messages' },
			{ kind: 'field', component: 'packages/reports/src/built/components/ChiefOfStaffWidget.svelte', selector: 'textarea.cos-composer-input', prop: 'draft' }
		]);
		expect(fullCos[0].slots.find((s) => s.selector.includes('cos-actor'))?.droppedReason).toContain('computer owner');
		expect(fullCos[0].tileVariantField).toBe('computers[0].online');
		expect(fullCos[0].slots.find((s) => s.selector === 'span.cos-widget-status')?.label).toContain('.cos-status-dot green ONLY when online');
		expect(fullCos[0].slots.find((s) => s.selector === 'span.cos-widget-status')?.source).toBe('computers[0].name · computers[0].online');
		expect(fullCos[0].slots.find((s) => s.kind === 'date')).toMatchObject({ source: 'messages[0].time', formatter: 'timeLabel' });
		expect(slotMapIssues(fullCos, design)).toEqual([]);

		const nyaMaps = deriveComponentSlotMaps('HubNeedsYouAnswerPage', design, [
			{ kind: 'field', component: 'packages/reports/src/built/pages/HubNeedsYouAnswerPage.svelte', selector: 'main', prop: 'ask' },
			{ kind: 'field', component: 'packages/reports/src/built/components/AskAnswerForm.svelte', selector: 'p.ask-question', prop: 'question' },
			{ kind: 'field', component: 'packages/reports/src/built/components/AskAnswerForm.svelte', selector: 'ul.ask-options', prop: 'options' },
			{ kind: 'field', component: 'packages/reports/src/built/components/AskAnswerForm.svelte', selector: '#ny-confirm', prop: 'confirm' }
		]);
		expect(nyaMaps).toHaveLength(2);
		expect(nyaMaps[0].slots[0]).toMatchObject({ selector: 'h1#ny-title', source: 'ask.title', emptyText: 'Question not found' });
		expect(nyaMaps[1].slots.map((s) => s.source)).toEqual(['question', 'options', 'confirm']);
		expect(slotMapIssues(nyaMaps, design)).toEqual([]);

		const remMaps = deriveComponentSlotMaps('HubRemindersPage', design, [
			{ kind: 'field', component: 'packages/reports/src/built/components/ReminderCard.svelte', selector: 'main', prop: 'reminder' }
		]);
		expect(remMaps).toHaveLength(1);
		expect(remMaps[0].slots.map((s) => s.source)).toEqual(['reminder.title', 'reminder.dueAt', 'reminder.receiptState']);
		expect(slotMapIssues(remMaps, design)).toEqual([]);

		const tdMaps = deriveComponentSlotMaps('HubTaskDetailPage', design, [
			{ kind: 'field', component: 'packages/reports/src/built/pages/HubTaskDetailPage.svelte', selector: 'main h1', prop: 'title' },
			{ kind: 'field', component: 'packages/reports/src/built/pages/HubTaskDetailPage.svelte', selector: 'main .ny-latest-note p', prop: 'latestNote' }
		]);
		expect(tdMaps).toHaveLength(1);
		expect(tdMaps[0].slots.find((s) => s.selector === 'main h1')).toMatchObject({ source: 'title', emptyText: 'Task not found' });
		expect(tdMaps[0].slots.find((s) => s.selector === 'main .ny-glyph')?.droppedReason).toContain('42px');
		expect(tdMaps[0].slots.find((s) => s.source === 'latestNote')?.label).toContain('Latest note');
		expect(componentSlotMapSchema.safeParse(tdMaps[0]).success).toBe(true);
		expect(slotMapIssues(tdMaps, design)).toEqual([]);
	});

	it('ProjectFactoryDetail uses part.name and slotMapIssues refuses missing/empty populated fixture sources unless optional', () => {
		const design = [{ viewport: 'desktop', html: '<main><nav class="ex-crumb"></nav></main>' }];
		const factoryMaps = deriveComponentSlotMaps('ProjectFactoryDetail', design, [
			{ kind: 'route', component: 'src/pages/ProjectFactoryDetail.svelte', selector: 'nav.ex-crumb a:nth-of-type(2)', prop: 'project' },
			{ kind: 'field', component: 'src/pages/ProjectFactoryDetail.svelte', selector: 'main', prop: 'part' }
		]);
		expect(factoryMaps[0].slots[1].source).toBe('part.name');

		const states = [
			{
				name: 'populated',
				fixtureProps: {
					'src/pages/ProjectFactoryDetail.svelte': {
						part: {
							name: 'ReadTasks',
							plainSummary: 'Loads workspace tasks.',
							projectName: 'Example Project',
							preview: { thumbUrl: '/part-previews/sample-factory-thumb.webp' }
						}
					}
				}
			}
		];
		expect(slotMapIssues(factoryMaps, design, states)).toEqual([]);
		const noPreviewStates = [
			{
				name: 'populated',
				fixtureProps: {
					'src/pages/ProjectFactoryDetail.svelte': {
						part: { name: 'ReadTasks', plainSummary: 'Loads workspace tasks.', projectName: 'Example Project', preview: null }
					}
				}
			}
		];
		expect(slotMapIssues(factoryMaps, design, noPreviewStates).join('\n')).toContain('at least one existing preview image');

		const badMaps = [
			{
				...factoryMaps[0],
				slots: [
					factoryMaps[0].slots[0],
					{ selector: 'nav.ex-crumb span[aria-current="page"]', kind: 'meta' as const, source: 'part.title' }
				]
			}
		];
		expect(slotMapIssues(badMaps, design, states).join('\n')).toContain('part.title');

		const optMaps = [
			{
				...factoryMaps[0],
				slots: [
					factoryMaps[0].slots[0],
					{ selector: 'nav.ex-crumb span[aria-current="page"]', kind: 'meta' as const, source: 'part.title', optional: true }
				]
			}
		];
		expect(slotMapIssues(optMaps, design, states)).toEqual([]);

		const missingPreviewStates = [
			{
				name: 'populated',
				fixtureProps: {
					'src/pages/ProjectFactoryDetail.svelte': {
						part: { name: 'ReadTasks', plainSummary: 'Loads workspace tasks.', projectName: 'Example Project', preview: { thumbUrl: '/part-previews/000000000000-thumb.webp' } }
					}
				}
			}
		];
		expect(slotMapIssues(factoryMaps, design, missingPreviewStates).join('\n')).toContain('000000000000-thumb.webp');

		const validPreviewStates = [
			{
				name: 'populated',
				fixtureProps: {
					'src/pages/ProjectFactoryDetail.svelte': {
						part: { name: 'ReadTasks', plainSummary: 'Loads workspace tasks.', projectName: 'Example Project', preview: { thumbUrl: '/part-previews/sample-page-thumb.webp' } }
					}
				}
			}
		];
		expect(slotMapIssues(factoryMaps, design, validPreviewStates)).toEqual([]);

		const nonPartPreviewBadStates = [
			{
				name: 'populated',
				fixtureProps: {
					'src/pages/ProjectPageDetail.svelte': {
						part: { previews: { design: [{ url: '/api/reports/example-project/example-page/populated-desktop.png' }] } }
					},
					'src/pages/ProjectComponentDetail.svelte': {
						part: { screenshots: { design: [{ url: '/captures/component-card-1-populated-desktop.png' }] } }
					}
				}
			}
		];
		const widened = slotMapIssues([], design, nonPartPreviewBadStates).join('\n');
		expect(widened).toContain('/api/reports/example-project/example-page/populated-desktop.png');
		expect(widened).toContain('/captures/component-card-1-populated-desktop.png');

		const partsMaps = deriveComponentSlotMaps('ProjectParts', design, [
			{ kind: 'route', component: 'src/pages/ProjectParts.svelte', selector: 'nav.ex-crumb a:nth-of-type(2)', prop: 'project' },
			{ kind: 'field', component: 'src/pages/ProjectParts.svelte', selector: 'main', prop: 'overview' }
		]);
		const partsBadPopulatedStates = [
			{
				name: 'populated',
				fixtureProps: {
					'src/pages/ProjectParts.svelte': {
						overview: {
							projectName: 'Sample Project',
							changedParts: [
								{ id: 'page-home', title: 'Home', kind: 'page', category: 'pages' },
								{ id: 'comp-card', title: 'Card', kind: 'component', category: 'components' }
							]
						}
					}
				}
			},
			{
				name: 'disabled',
				fixtureProps: {
					'src/pages/ProjectParts.svelte': {
						overview: {
							projectName: 'Sample Project',
							changedParts: [
								{ id: 'page-home', title: 'Home', kind: 'page', category: 'pages', preview: { thumbUrl: '/part-previews/sample-page-thumb.webp' } }
							]
						}
					}
				}
			}
		];
		expect(slotMapIssues(partsMaps, design, partsBadPopulatedStates).join('\n')).toContain('at least one existing preview image');

		const badAskOptions = [
			{
				name: 'populated',
				fixtureProps: {
					'packages/reports/src/built/components/AskAnswerForm.svelte': {
						question: 'Approve?',
						options: [{ id: 'ask-1', options: [{ label: 'Approve plan' }, { label: 'Ask for changes' }] }],
						confirm: 'deploy'
					}
				}
			}
		];
		expect(slotMapIssues([], design, badAskOptions).join('\n')).toContain('prop "options"[0] must have a non-empty string "label"');
		const goodAskOptions = [
			{
				name: 'populated',
				fixtureProps: {
					'packages/reports/src/built/components/AskAnswerForm.svelte': {
						question: 'Approve?',
						options: [
							{ label: 'Approve plan', effect: 'Continues build', recommended: true },
							{ label: 'Ask for changes', effect: 'Sends back' }
						],
						confirm: 'deploy'
					}
				}
			}
		];
		expect(slotMapIssues([], design, goodAskOptions)).toEqual([]);
	});
});
