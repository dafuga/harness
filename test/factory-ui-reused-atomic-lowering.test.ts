import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { addReusedPlanModules } from '../src/commands/development-tooling/factory-command/factoryRunUiReusedModules';

describe('addReusedPlanModules atomic tag lowering', () => {
	it('lowers hx-img and hx-button in ExplorerCaptureGallery.svelte to real img/button with src', () => {
		const root = process.cwd();
		const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
		const modules = new Map<string, string>([
			[
				'/src/pages/ProjectPageDetail.svelte',
				"import ExplorerCaptureGallery from '../../packages/reports/src/components/explorer-ui/explorer-gallery/ExplorerCaptureGallery.svelte';\nexport default ExplorerCaptureGallery;\n"
			]
		]);

		addReusedPlanModules(root, head, modules);

		const compiled = modules.get(
			'/packages/reports/src/components/explorer-ui/explorer-gallery/ExplorerCaptureGallery.svelte'
		);
		expect(compiled).toBeDefined();
		expect(compiled).not.toContain('hx-img');
		expect(compiled).not.toContain('hx-button');
		expect(compiled).toMatch(/<img\b/i);
		expect(compiled).toContain('src');
	});
});
