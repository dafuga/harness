import { describe, expect, it } from 'vitest';
import {
	baseElementRulesPromptLines,
	checkDlBaseStyleOverride,
	checkGlobalImportantChildOverride,
	readBaseElementStyleRules
} from '../src/commands/development-tooling/factory-command/uiBaseStylesheetRules';
import {
	buildVisualRepairPrompt,
	resolveFailingOwnerParts,
	runUiVisualRepairLoop,
	type UiVisualRepairBrief
} from '../src/commands/development-tooling/factory-command/factoryRunUiRepairLoop';

const BAD_013932_PROJECT_CARD = `<script lang="ts">
import type { ProjectCardProps } from './ProjectCard.types';
let { project = {} }: ProjectCardProps = $props();
</script>
<article class="project-card">
  <h2 class="card-title">{project.name}</h2>
  <dl class="card-meta">
    <div class="meta-row"><dt class="meta-label">Lead</dt><dd class="meta-value">{project.ownerId}</dd></div>
  </dl>
</article>
<style>
.card-meta{margin:0;padding:0;display:grid;gap:6px;font-size:13px;min-width:0}
.meta-row{display:flex;align-items:baseline;gap:8px;min-width:0}
.meta-label{flex:0 0 78px}
.meta-value{margin:0;min-width:0;overflow-wrap:anywhere}
</style>`;

const GOOD_PROJECT_CARD_GRID = BAD_013932_PROJECT_CARD.replace(
	'.card-meta{margin:0;padding:0;display:grid;gap:6px;font-size:13px;min-width:0}',
	'.card-meta{margin:0;padding:0;display:grid;grid-template-columns:minmax(0,1fr);gap:6px;font-size:13px;min-width:0}'
);

const GOOD_PROJECT_CARD_FLEX = BAD_013932_PROJECT_CARD.replace(
	'.card-meta{margin:0;padding:0;display:grid;gap:6px;font-size:13px;min-width:0}',
	'.card-meta{margin:0;padding:0;display:flex;flex-direction:column;gap:6px;font-size:13px;min-width:0}'
);

const HUB_PROJECTS_PAGE_011431 = `<script lang="ts">
import ProjectCard from '../components/ProjectCard.svelte';
let { projects = [] } = $props();
</script>
<main class="projects-page"><div class="projects-grid">{#each projects as p}<ProjectCard project={p} />{/each}</div></main>
<style>
.project-card-shell :global(.card-meta) { grid-template-columns: minmax(0, 1fr); width: 100%; }
</style>`;

const HUB_PROJECTS_PAGE_GLOBAL_IMPORTANT = `<script lang="ts">
import ProjectCard from '../components/ProjectCard.svelte';
let { projects = [] } = $props();
</script>
<main class="projects-page"><div class="projects-grid">{#each projects as p}<ProjectCard project={p} />{/each}</div></main>
<style>
.project-card-shell :global(.card-meta) { grid-template-columns: minmax(0, 1fr) !important; }
</style>`;

describe('base stylesheet bare-element extraction, <dl> guard, and repair-loop owner routing', () => {
	it('extracts bare element rules directly from repo stylesheets including design-1.css dl and dd', () => {
		const rules = readBaseElementStyleRules(process.cwd());
		expect(rules.some((r) => r.includes('design-1.css:') && /\bdl\b/.test(r) && r.includes('100px 1fr'))).toBe(true);
		expect(rules.some((r) => r.includes('design-1.css:') && /\bdd\b/.test(r))).toBe(true);
		expect(rules.some((r) => r.includes('workspace-0.css:') && /\bh1\b/.test(r))).toBe(true);

		const prompt = baseElementRulesPromptLines(process.cwd());
		expect(prompt).toContain('design-1.css: dl {');
		expect(prompt).toContain('grid-template-columns: minmax(0, 1fr)');
	});

	it('rejects Projects 013932 ProjectCard <dl> missing grid-template-columns and accepts explicit columns or flex/block', () => {
		const bad = checkDlBaseStyleOverride(
			'packages/reports/src/built/components/ProjectCard.svelte',
			BAD_013932_PROJECT_CARD
		);
		expect(bad).toHaveLength(1);
		expect(bad[0]).toContain('design-1.css');
		expect(bad[0]).toContain('100px 1fr');
		expect(bad[0]).toContain('grid-template-columns: minmax(0, 1fr)');

		expect(
			checkDlBaseStyleOverride(
				'packages/reports/src/built/components/ProjectCard.svelte',
				GOOD_PROJECT_CARD_GRID
			)
		).toEqual([]);
		expect(
			checkDlBaseStyleOverride(
				'packages/reports/src/built/components/ProjectCard.svelte',
				GOOD_PROJECT_CARD_FLEX
			)
		).toEqual([]);
	});

	it('refuses page :global(...) !important overrides targeting a child built in the same run', () => {
		const builtChild = {
			path: 'packages/reports/src/built/components/ProjectCard.svelte',
			content: GOOD_PROJECT_CARD_GRID
		};
		const bad = checkGlobalImportantChildOverride([
			{ path: 'packages/reports/src/built/pages/HubProjectsPage.svelte', content: HUB_PROJECTS_PAGE_GLOBAL_IMPORTANT },
			builtChild
		]);
		expect(bad).toHaveLength(1);
		expect(bad[0]).toContain(':global(.card-meta)');
		expect(bad[0]).toContain('ProjectCard.svelte');

		// Accepted 011431 page without !important is not blocked by this rule
		const ok = checkGlobalImportantChildOverride([
			{ path: 'packages/reports/src/built/pages/HubProjectsPage.svelte', content: HUB_PROJECTS_PAGE_011431 },
			builtChild
		]);
		expect(ok).toEqual([]);
	});

	it('routes Projects 013932 <dd.meta-value> findings to ProjectCard in the repair loop instead of only HubProjectsPage', async () => {
		const bundle = JSON.stringify({
			files: [
				{ path: 'packages/reports/src/built/pages/HubProjectsPage.svelte', content: HUB_PROJECTS_PAGE_011431 },
				{ path: 'packages/reports/src/built/components/ProjectCard.svelte', content: BAD_013932_PROJECT_CARD }
			]
		});
		const cardOnlyError =
			'Eye review hard check failed (state="populated", part="HubProjectsPage", viewport=1440x900): Text wrapped in too-narrow box on <dd.meta-value> ("sam-example", width=14px, ~8 lines at 13px font) at 1440x900';
		expect(resolveFailingOwnerParts(cardOnlyError, 'HubProjectsPage', bundle)).toEqual(['ProjectCard']);

		const cardAndPageError = `${cardOnlyError} / First visible element starts too far below page root at 1440x900 (40px > 32px)`;
		expect(resolveFailingOwnerParts(cardAndPageError, 'HubProjectsPage', bundle)).toEqual([
			'ProjectCard',
			'HubProjectsPage'
		]);

		let capturedBrief: UiVisualRepairBrief | undefined;
		const bag: Record<string, unknown> = { 'ui-part-code': bundle };
		const res = await runUiVisualRepairLoop({
			triggerStep: 'test-part-and-eye-review',
			initialError: cardOnlyError,
			bag,
			runStep: async (stepId) => {
				if (stepId === 'code-part') capturedBrief = bag._uiVisualRepair as UiVisualRepairBrief;
				return { failed: false };
			}
		});
		expect(res.recovered).toBe(true);
		expect(res.rounds[0]?.failingPart).toBe('ProjectCard');
		expect(capturedBrief?.failingParts).toEqual(['ProjectCard']);
		const prompt = buildVisualRepairPrompt(capturedBrief!);
		expect(prompt).toContain('Repair ONLY "ProjectCard"');
		expect(prompt).toContain(':global(...) !important');
	});
});
