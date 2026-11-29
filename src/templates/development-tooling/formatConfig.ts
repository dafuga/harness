// @harness-uid u_deaad7txr3
import type { PlannedFile } from '../../core/development-tooling/files';

export function formatConfigFiles(): PlannedFile[] {
	return [
		{
			path: '.gitignore',
			contents: 'node_modules/\ndist/\ncoverage/\n.svelte-kit/\nbuild/\n.cache/\n.env\n.env.*\n'
		},
		{
			path: '.prettierrc',
			contents:
				'{\n\t"useTabs": true,\n\t"singleQuote": true,\n\t"trailingComma": "none",\n\t"printWidth": 100\n}\n'
		},
		{
			path: '.prettierignore',
			// Harness writes loop records as plain JSON, so the format check leaves them alone.
			contents:
				'node_modules\ndist\ncoverage\n.svelte-kit\nbuild\n.cache\n*.cpp\n*.h\n*.hpp\n*.py\n*.sh\n*.wasm\nspecification/loops\n'
		}
	];
}
