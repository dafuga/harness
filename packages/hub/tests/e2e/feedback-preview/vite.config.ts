import { resolve } from 'node:path';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { atomicComponents } from '../../../../../src/templates/development-tooling/atomicPreprocess.js';

export default {
	plugins: [svelte({ configFile: false, preprocess: [atomicComponents()] })],
	resolve: {
		alias: {
			'$app/state': resolve(import.meta.dirname, 'state.ts'),
			$reports: resolve(import.meta.dirname, '../../../../reports/src'),
			$desktop: resolve(import.meta.dirname, '../../../../desktop/src')
		}
	}
};
