// @harness-uid u_wsau7njqqr
import { readFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join } from 'node:path';
import { inspectLink } from './replaceSymlink';
import type { TrackerBundleLayout } from './trackerBundleLayout.types';
import type { ReleaseLink } from './trackerSessionLinks.types';

const releaseFiles = { harness: 'harness', tracker: 'tracker-shim.sh' };

/** The directory the service launches managed sessions' tools from, when it is configured. */
async function sessionToolDirectory(config: string): Promise<string | null> {
	try {
		const { hostEffects } = JSON.parse(await readFile(config, 'utf8'));
		const directory: unknown = hostEffects?.launch?.managed?.trackerBinDirectory;
		return typeof directory === 'string' && isAbsolute(directory) ? directory : null;
	} catch {
		return null;
	}
}

/**
 * The tool links managed sessions are launched from. Only links that already point into a
 * staged release are returned; a wrapper or a link someone else made is never replaced.
 */
export async function trackerSessionLinks(
	config: string,
	layout: TrackerBundleLayout
): Promise<ReleaseLink[]> {
	const directory = await sessionToolDirectory(config);
	if (directory === null) return [];
	const links: ReleaseLink[] = [];
	for (const [name, file] of Object.entries(releaseFiles)) {
		const path = join(directory, name);
		const state = await inspectLink(path);
		const staged =
			state.kind === 'link' &&
			basename(state.target) === file &&
			dirname(dirname(state.target)) === layout.releases;
		if (staged && path !== layout.launcher && path !== layout.entry) links.push({ path, file });
	}
	return links;
}
