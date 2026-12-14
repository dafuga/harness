import { describe, expect, it } from 'vitest';
import {
	approvedCatalogComponents,
	bareRepoImportHint,
	compositionPromptText,
	relativeImportSpecifier
} from '../src/commands/development-tooling/factory-command/uiWiringComposition';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';

describe('Gap 1: refuse bare repo-path imports at code-part with exact relative import hints', () => {
	const pagePath = 'src/pages/ProjectPageDetail.svelte';
	const barePageHeading = 'packages/reports/src/built/components/PageHeading.svelte';
	const expectedPageHeading = '../../packages/reports/src/built/components/PageHeading.svelte';
	const expectedGallery =
		'../../packages/reports/src/components/explorer-ui/explorer-gallery/ExplorerCaptureGallery.svelte';

	it('computes exact relative imports and includes them in compositionPromptText', () => {
		expect(relativeImportSpecifier(pagePath, barePageHeading)).toBe(expectedPageHeading);
		const prompt = compositionPromptText('ProjectPageDetail', pagePath);
		expect(prompt).toContain(`import PageHeading from '${expectedPageHeading}'`);
		expect(prompt).toContain(`import ExplorerCaptureGallery from '${expectedGallery}'`);
		expect(prompt).toContain('NEVER use a bare "packages/..." or "src/..." specifier');
	});

	it('refuses bare repo-path import from ProjectPageDetail Attempt 1 before browser trip', () => {
		const approved = approvedCatalogComponents('ProjectPageDetail');
		const hint = bareRepoImportHint(pagePath, barePageHeading, approved);
		expect(hint).toContain(`bare repo-path import "${barePageHeading}"`);
		expect(hint).toContain(`"${expectedPageHeading}"`);

		const badSource = `<script lang="ts">
import PageHeading from '${barePageHeading}';
import ExplorerCaptureGallery from '${expectedGallery}';
let { part = null, projectId = '' }: { part?: any; projectId?: string } = $props();
</script>
<main data-part="ProjectPageDetail" data-field="part">
	<PageHeading title={part?.title || 'Part'} />
	<ExplorerCaptureGallery items={part?.gallery ?? []} />
</main>`;

		const plan = {
			target: 'ProjectPageDetail',
			kind: 'page' as const,
			bindings: [
				{
					kind: 'field' as const,
					selector: 'main',
					label: 'Part',
					component: pagePath,
					prop: 'part',
					factory: 'ReadPartDetail',
					step: 'read-part-detail',
					port: 'part'
				},
				{
					kind: 'field' as const,
					selector: 'main',
					label: 'Project ID',
					component: pagePath,
					prop: 'projectId',
					factory: 'route',
					step: 'route-param',
					port: 'route-param'
				}
			],
			components: [
				{ component: pagePath, actions: [], fields: ['part -> ReadPartDetail.read-part-detail'], missingFactories: [] }
			],
			issues: []
		};
		const bundle = JSON.stringify({ files: [{ path: pagePath, content: badSource }] });
		const issues = verifyUi(plan as never, bundle);
		expect(
			issues.some((i) => i.includes('bare repo-path import') && i.includes(expectedPageHeading))
		).toBe(true);
	});
});
