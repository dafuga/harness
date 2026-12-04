// @harness-uid u_wsau7njqqr
// @harness-uid u_tb8wj3mrxk
import { access } from 'node:fs/promises';
import { join } from 'node:path';
import type { TrackerBundleInput, TrackerBundleOutcome } from './TrackerBundleService.types';
import { bundledTrackerFiles, trackerBundleLayout } from './trackerBundleLayout';
import type { TrackerBundleLayout } from './trackerBundleLayout.types';
import type { ReleaseLink } from './trackerSessionLinks.types';
import { stageTrackerRelease } from './stageTrackerRelease';
import { inspectLink, replaceSymlink } from './replaceSymlink';
import { recordRelease } from './trackerBundleRecord';
import { withNativeActivationLock } from './nativeActivationLock';
import { trackerFloorRefusal } from './trackerRevisionFloor';
import { activateService, serviceConfig } from './activateTrackerService';
import { trackerSessionLinks } from './trackerSessionLinks';
import { isTrackerServe, readAgentProgram } from './trackerLaunchAgent';

async function present(path: string): Promise<boolean> {
	return access(path).then(
		() => true,
		() => false
	);
}

/** The links this bundle owns. A file or directory someone else put there is never replaced. */
async function foreignEntry(layout: TrackerBundleLayout): Promise<string | null> {
	for (const path of [layout.launcher, layout.entry])
		if ((await inspectLink(path)).kind === 'other') return path;
	return null;
}

/**
 * Installs or updates the Tracker that ships inside Harness.app. The service keeps its
 * configuration, role, database and logs; only the executable it runs changes, and a release
 * that does not become ready is replaced by the one that was running.
 */
export async function installBundledTracker(
	input: TrackerBundleInput
): Promise<TrackerBundleOutcome> {
	const files = bundledTrackerFiles(input.app);
	if (!(await present(files.executable)) || !(await present(files.shim)))
		return { status: 'not-bundled' };
	const layout = trackerBundleLayout(input.home);
	const outcome = await withNativeActivationLock(
		layout.lock,
		() => apply(input, layout, files),
		10
	);
	return outcome ?? { status: 'refused', reason: 'Another native install is running on this Mac.' };
}

/** Points each link into the release and returns what it held, for a rollback. */
async function repointLinks(links: ReleaseLink[], release: string) {
	const before = await Promise.all(
		links.map(async ({ path }) => ({ path, state: await inspectLink(path) }))
	);
	for (const { path, file } of links) await replaceSymlink(path, join(release, file));
	return before;
}

async function bundleRefusal(
	input: TrackerBundleInput,
	layout: TrackerBundleLayout,
	program: string[] | null
): Promise<string | null> {
	if (program !== null && !isTrackerServe(program))
		return 'The Tracker LaunchAgent is not a Tracker service.';
	const foreign = await foreignEntry(layout);
	if (foreign) return `${foreign} is not a link this app owns.`;
	const active = await input.host.activeExecutable?.();
	if (active && !(await present(active))) return 'The loaded Tracker executable is missing.';
	return trackerFloorRefusal(
		[...(program ? [program[0]] : []), ...(active ? [active] : []), layout.launcher],
		input.revision,
		input.ancestors
	);
}

async function apply(
	input: TrackerBundleInput,
	layout: TrackerBundleLayout,
	files: ReturnType<typeof bundledTrackerFiles>
): Promise<TrackerBundleOutcome> {
	const program = await readAgentProgram(layout.agent, input.host);
	const refusal = await bundleRefusal(input, layout, program);
	if (refusal) return { status: 'refused', reason: refusal };
	const staged = await stageTrackerRelease(files, layout.releases, input.revision);
	const executable = join(staged.directory, 'harness');
	// Every link moves before the service restarts, so it never starts beside an older one.
	const before = await repointLinks(
		[
			{ path: layout.launcher, file: 'harness' },
			{ path: layout.entry, file: 'tracker-shim.sh' },
			...(await trackerSessionLinks(serviceConfig(program, layout.config), layout))
		],
		staged.directory
	);
	const result = await activateService({ input, layout, program, executable, before });
	if (result.status === 'rolled-back') return { ...result, release: staged.id };
	const record = { file: layout.record, releases: layout.releases, revision: input.revision };
	await recordRelease(record, staged.id, result.previousRelease ? [result.previousRelease] : []);
	if (result.outcome === 'cli-only')
		return { status: 'cli-only', release: staged.id, reason: 'no-configuration' };
	if (result.outcome === 'current') return { status: 'current', release: staged.id };
	return {
		status: 'installed',
		release: staged.id,
		previous: result.previousRelease,
		restarted: result.restarted
	};
}
