import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { planUi, uiStates } from '../src/commands/development-tooling/factory-command/uiWiringPlan';
import { buildInstructions } from '../src/commands/development-tooling/factory-command/uiWiringRun';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';
import {
	galleryIssues,
	galleryPromptText,
	gallerySourceIssues,
	gallerySpecFor,
	isGalleryTarget
} from '../src/commands/development-tooling/factory-command/uiWiringGallery';
import type { CompositionBindingRow } from '../src/commands/development-tooling/factory-command/uiWiringComposition';
import { withTempRepo } from './support/temporary';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const row = (component: string, prop: string): CompositionBindingRow => ({
	kind: 'field',
	selector: 'h1',
	label: prop,
	component,
	prop,
	factory: 'ProjectPageDetailFactory',
	step: 'load-proof',
	port: prop
});
const page = 'packages/reports/src/built/pages/ProjectPageDetail.svelte';
const gallery =
	'packages/reports/src/components/explorer-ui/explorer-gallery/ExplorerCaptureGallery.svelte';
const monolithRows = [row(page, 'title'), row(page, 'captureUrl')];
const composedRows = [row(gallery, 'items'), row(page, 'counts')];

test('gallery spec covers explorer detail targets with the capture gallery component', () => {
	for (const target of [
		'ProjectPageDetail',
		'ProjectComponentDetail',
		'HubProjectPageDetailPage'
	]) {
		expect(isGalleryTarget(target), target).toBe(true);
		expect(
			gallerySpecFor(target)?.required.map((r) => r.name),
			target
		).toEqual(['ExplorerCaptureGallery']);
	}
	expect(gallerySpecFor('ProjectPages')).toBeUndefined();
	expect(gallerySpecFor('ProjectComponents')).toBeUndefined();
	expect(gallerySpecFor('Cart')).toBeUndefined();
	expect(gallerySpecFor('TaskDetail')).toBeUndefined();
	expect(isGalleryTarget('Cart')).toBe(false);
});

test('monolith gallery bindings are rejected; composed bindings pass', () => {
	const issues = galleryIssues('ProjectPageDetail', monolithRows).join('\n');
	expect(issues).toMatch(/must compose/);
	expect(issues).toContain('ExplorerCaptureGallery');
	expect(issues).toMatch(/monolith/);
	expect(galleryIssues('ProjectPageDetail', composedRows)).toEqual([]);
	expect(galleryIssues('Cart', monolithRows)).toEqual([]);
	expect(galleryIssues('ProjectPageDetail', [])).toEqual([]);
});

test('build prompt requires real TestFactory captures for gallery targets only', () => {
	const text = galleryPromptText('ProjectComponentDetail');
	expect(text).toContain('ExplorerCaptureGallery');
	expect(text).toContain('TestFactory');
	expect(text).toContain('Captured from build');
	expect(text).toMatch(/keyboard/i);
	expect(text).toMatch(/design/i);
	expect(galleryPromptText('Cart')).toBe('');
	expect(galleryPromptText('ProjectPages')).toBe('');
});

test('monolith bundle source is rejected; composed bundle passes', () => {
	expect(gallerySourceIssues('ProjectPageDetail', [page]).join('\n')).toMatch(/monolith/);
	expect(gallerySourceIssues('ProjectPageDetail', [page, gallery])).toEqual([]);
	expect(gallerySourceIssues('Cart', [page])).toEqual([]);
});

test('planUi records gallery rejection and buildInstructions carry the gallery prompt', async () => {
	await withTempRepo(async (repo) => {
		const states = uiStates.map((name) => ({ name, when: 'x ' + name, shows: 'Show x' }));
		const inventory = [
			{ kind: 'field' as const, selector: 'h1', label: 'title' },
			{ kind: 'field' as const, selector: 'p', label: 'captureUrl' }
		];
		const plan = planUi(repo.root, 'ProjectPageDetail', inventory, {
			bindings: monolithRows,
			states
		});
		expect(plan.issues.join('\n')).toMatch(/ExplorerCaptureGallery/);
		for (const draft of [false, true]) {
			expect(buildInstructions(plan, draft), `draft=${draft}`).toContain('ExplorerCaptureGallery');
			expect(buildInstructions(plan, draft)).toContain('TestFactory');
		}
		const composed = planUi(repo.root, 'ProjectPageDetail', inventory, {
			bindings: composedRows,
			states
		});
		expect(composed.issues.some((i) => i.includes('ExplorerCaptureGallery'))).toBe(false);
		expect(buildInstructions(composed, false)).toContain('ExplorerCaptureGallery');
	});
});

test('verifyUi rejects a bundle without the gallery component', () => {
	const bindings = [
		{
			...row(page, 'title'),
			module: 'm',
			moduleSha256: null,
			definitionSha256: null
		}
	];
	const plan = {
		version: 1 as const,
		target: 'ProjectComponentDetail',
		inventory: [],
		bindings,
		states: [],
		issues: []
	};
	const source = `<script lang="ts">import type { ProjectComponentDetailProps } from './ProjectComponentDetail.types';let {title}: ProjectComponentDetailProps = $props();</script><h1 data-field="title">{title}</h1>`;
	const code = JSON.stringify({ files: [{ path: page, content: source }] });
	const issues = verifyUi(plan as never, code);
	expect(issues.join('\n')).toContain('ExplorerCaptureGallery');
	expect(repoRoot).toContain('');
});

test('shell and project build briefs require working navigation and real platform evidence', () => {
	const prompt = (target: string, draft: boolean) =>
		buildInstructions(planUi(repoRoot, target, [], { bindings: [], states: [] }), draft);
	for (const draft of [true, false]) {
		const shell = prompt('HubPagesShell', draft);
		for (const rule of [
			'display:flex',
			'align-items:center',
			'1.75',
			'gear',
			'page picker',
			'SvelteKit'
		])
			expect(shell).toContain(rule);
		const detail = prompt('HubProjectDetailPage', draft);
		for (const rule of ['Web', 'Mac window', 'iPhone', 'TestFactory', 'No screenshot yet', 'Open'])
			expect(detail).toContain(rule);
		for (const target of [
			'HubProjectsPage',
			'ProjectPages',
			'ProjectComponents',
			'ProjectFactories'
		]) {
			const tiles = prompt(target, draft);
			expect(tiles).toContain('square');
			expect(tiles).toContain('broken image');
			for (const rule of [
				'strictly for end users',
				'user-facing headings',
				'Harness logo',
				'breadcrumb',
				'break-all',
				'clipping',
				'ui-local',
				'returned by the operation'
			])
				expect(tiles).toContain(rule);
		}
		expect(prompt('Cart', draft)).not.toContain('Mac window');
	}
}, 15_000);
