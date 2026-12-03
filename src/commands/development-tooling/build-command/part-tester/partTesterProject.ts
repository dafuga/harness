// @harness-uid u_kw7hf3onif
import type { TesterProject } from './partTester.types';

/**
 * The one place that knows a built project. Today `harness build page` builds into the Hub:
 * its layout loads these stylesheets (the --hx-* tokens come with the first) and the approved
 * designs are drawn in the light theme. Aliases are read from the package's svelte.config.js.
 */
const projects: TesterProject[] = [
	{
		root: 'packages/hub',
		styles: [
			'$desktop/lib/styles/workspace.css',
			'$desktop/lib/styles/design.css',
			'/src/lib/styles/hub.css',
			'/src/lib/styles/hub-list.css'
		],
		html: 'lang="en" data-theme="light"'
	}
];

/** The project a part's file belongs to; a package the tester does not know loads no global styles. */
export function partTesterProject(target: string): TesterProject {
	const known = projects.find((project) => target.startsWith(project.root + '/'));
	const root = /^(packages\/[^/]+)\//.exec(target)?.[1] ?? '.';
	return known ?? { root, styles: [], html: 'lang="en"' };
}
