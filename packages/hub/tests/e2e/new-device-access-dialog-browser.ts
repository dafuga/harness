import { fileURLToPath } from 'node:url';
import { svelte, vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { build } from 'vite';
import type { Page } from '@playwright/test';
import { atomicComponents } from '../../../../src/templates/development-tooling/atomicPreprocess.js';

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

/** Compile the app component against its real styles, without adding a Hub route. */
export async function deviceAccessExample() {
	const output = await build({
		configFile: false,
		root: path('../../'),
		logLevel: 'error',
		plugins: [
			svelte({
				configFile: false,
				compilerOptions: { css: 'injected' },
				preprocess: [atomicComponents(), vitePreprocess()]
			})
		],
		resolve: {
			alias: {
				$reports: path('../../../reports/src'),
				$shared: path('../../../reports/src/components')
			}
		},
		build: {
			write: false,
			lib: {
				entry: path('./new-device-access-dialog-example.ts'),
				name: 'DeviceAccessExample',
				formats: ['iife']
			},
			assetsInlineLimit: () => true
		}
	});
	if (!Array.isArray(output)) throw new Error('Expected the compiled device access example.');
	const emitted = output.flatMap((bundle) => bundle.output);
	const script = emitted.find((file) => file.type === 'chunk');
	const css = emitted.find((file) => file.type === 'asset' && file.fileName.endsWith('.css'));
	if (!script || !css) throw new Error('Device access example assets are missing.');
	return { script: script.code, css: css.source.toString() };
}

export async function loadDeviceAccessExample(
	page: Page,
	example: Awaited<ReturnType<typeof deviceAccessExample>>
) {
	await page.route('**/*', (route) => route.abort());
	await page.setContent(
		'<!doctype html><html lang="en" data-theme="light"><meta name="viewport" content="width=device-width, initial-scale=1"><body></body></html>'
	);
	await page.addStyleTag({ content: example.css });
	await page.addScriptTag({ content: example.script });
}
