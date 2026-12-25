import { prototypeParts } from '../../../../scripts/shared-checks/checkUnitRegistry';
import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import contracts from '../../../reports/src/lib/projects-sessions/hub-home/hubContracts.json' with { type: 'json' };
import { resolve } from 'node:path';

const here = import.meta.dirname;
const reports = resolve(here, '../../../reports/src');
export default defineConfig({
	plugins: [
		svelte(),
		{
			name: 'registered-components',
			enforce: 'pre',
			transform(code, id) {
				if (id !== resolve(here, 'component.ts')) return;
				const chosen = process.env.HUB_PREVIEW_PARTS?.split(',');
				const names = Object.keys({ ...contracts.contracts, ...prototypeParts }).filter(
					(name) => !name.endsWith('Factory') && (!chosen || chosen.includes(name))
				);
				return code.replaceAll(
					'/*.svelte',
					names.length > 1 ? '/{' + names.join(',') + '}.svelte' : '/' + names[0] + '.svelte'
				);
			}
		}
	],
	resolve: {
		alias: {
			$reports: reports,
			$desktop: resolve(here, '../../../desktop/src'),
			$shared: reports + '/components',
			$lib: resolve(here, '../../src/lib')
		}
	},
	build: {
		outDir: resolve(here, '../../.cache/unit-preview'),
		cssCodeSplit: false,
		rollupOptions: {
			input: resolve(here, 'component.ts'),
			output: { entryFileNames: 'preview.js', assetFileNames: '[name][extname]' }
		}
	}
});
