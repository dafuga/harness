// @harness-uid u_kw7hf3onif
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type { BuildAppSettings } from './buildAppSettings.types';

const folder = z
	.string()
	.min(1)
	.transform((path) => (path.endsWith('/') ? path : path + '/'));

const settings = z.object({
	app: z
		.object({
			package: z.string().min(1).optional(),
			modules: z.array(folder).default([]),
			pageHeaders: z
				.array(
					z.object({
						artboard: z.string().min(1),
						element: z.string().regex(/^[a-z][a-z0-9-]*\.[\w-]+$/)
					})
				)
				.default([])
		})
		.default({ modules: [], pageHeaders: [] })
});

/**
 * Pure: the app a project's `harness.build.json` text names under `app`. A project that names
 * none builds with no default package, no preferred module folders and no page-header rules.
 */
export function appSettings(text: string | undefined): BuildAppSettings {
	return settings.parse(text === undefined ? {} : JSON.parse(text)).app;
}

/** The app settings in `harness.build.json` at the root of the repository being built. */
export function readAppSettings(root: string): BuildAppSettings {
	const file = join(root, 'harness.build.json');
	return appSettings(existsSync(file) ? readFileSync(file, 'utf8') : undefined);
}
