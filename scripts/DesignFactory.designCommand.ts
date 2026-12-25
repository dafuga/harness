// @harness-uid u_wdxviez7fz
// Source-checkout experiment. Provider access is opt-in through --migrate.
import { execFileSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { DesignOptions } from './DesignFactory.layout.types';
import { outputFor } from './DesignFactory.layout';
import { ExpectedCliError } from '../src/core/errors';

export async function composeDesign(root: string, name: string, options: DesignOptions) {
	const source = realpathSync(fileURLToPath(new URL('../', import.meta.url)));
	if (realpathSync(root) !== source)
		throw new ExpectedCliError('Run this experiment in its Harness source checkout.');
	const dir = outputFor(name);
	if (options.migrate) {
		if (Object.entries(options).some(([key, value]) => value && !['migrate', 'json'].includes(key)))
			throw new ExpectedCliError(
				'Migration takes the Hub page name and its registered references only.'
			);
		const { migrate } = await import('./DesignFactory.hubModel');
		console.log(JSON.stringify(await migrate(name)));
		return;
	}
	try {
		execFileSync('bun', ['scripts/DesignFactory.plans.ts', '--design-only', '--composition'], {
			cwd: source,
			input: JSON.stringify({ name, options }),
			stdio: ['pipe', 'pipe', 'pipe']
		});
	} catch (error) {
		const reason = error as { stderr?: Buffer };
		throw new ExpectedCliError(
			reason.stderr
				?.toString()
				.split('\n')
				.find((line) => line.startsWith('Error:')) ??
				'Page generation failed. Check the page name, references and data.'
		);
	}
	const layout = JSON.parse(readFileSync(resolve(dir, 'layout.json'), 'utf8'));
	const file = resolve(dir, 'design.html');
	const recipe = JSON.parse(readFileSync(resolve(dir, 'recipe.json'), 'utf8'));
	const components = Object.keys(recipe.catalog);
	const pictures: string[] = [];
	if (options.screenshots) {
		const { chromium } = await import('playwright-core');
		const browser = await chromium.launch();
		try {
			const page = await browser.newPage({ offline: true, reducedMotion: 'reduce' });
			const errors: string[] = [];
			page.on('pageerror', (e) => errors.push(e.message));
			for (const [device, width, height] of [
				['desktop', 1440, 900],
				['phone', 390, 844]
			] as const) {
				await page.setViewportSize({ width, height });
				await page.goto(pathToFileURL(file).href);
				await page.waitForSelector('body[data-ready=default]', { timeout: 5000 });
				await page.evaluate(async () => {
					await document.fonts.ready;
				});
				const path = resolve(dir, 'design-' + device + '.png');
				await page.screenshot({ path, animations: 'disabled' });
				pictures.push(path);
			}
			if (errors.length) throw new ExpectedCliError(errors.join('\n'));
		} finally {
			await browser.close();
		}
	}
	const result = {
		page: name,
		layout: layout.layout.name,
		created: layout.created,
		references: layout.references.map((r: { name: string }) => r.name),
		source: 'mock store',
		file,
		components,
		pictures
	};
	console.log(
		options.json
			? JSON.stringify(result)
			: [
					name + ' · mock store · ' + components.length + ' reused components',
					layout.layout.name + (layout.created ? ' · added' : ' · reused'),
					file,
					...pictures
				].join('\n')
	);
}
