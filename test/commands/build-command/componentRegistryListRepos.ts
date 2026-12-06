import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseRegistryFile } from '../../../src/commands/development-tooling/build-command/componentRegistry';
import { gitRegistry } from '../../../src/commands/development-tooling/build-command/componentRegistryGit';
import { sharedListIn } from '../../../src/commands/development-tooling/build-command/componentRegistryLive';
import { git, registryRepos, repoConfig, shared, write } from './componentRegistryRepos';

/** The page whose plan named a part BrokerList, and the page of another batch. */
export const vault = 'VaultRequestsPage';
export const home = 'HubHomePage';
/** The name the plan reserved, and the batch's component that already is that part. */
export const brokerList = `${shared}/BrokerList.svelte`;
export const statusList = `${shared}/BrokerStatusList.svelte`;
export const brokerRef = 'refs/harness/components/packages-hub/brokerlist';

export type ListRepos = Awaited<ReturnType<typeof registryRepos>>;
const four = () => Date.parse('2026-12-04T16:00:00.000Z');

/** The list as one page reaches it from a checkout, as a plan or a build of that page does. */
export const listOf = (root: string, page: string, config = repoConfig) =>
	gitRegistry(root, config, page, four);

/** Two checkouts of a project whose `harness.build.json` names the fixture's bare remote. */
export async function listRepos() {
	const repos = await registryRepos();
	const settings = { registry: { branch: repoConfig.branch, publish: true } };
	for (const root of [repos.a, repos.b])
		writeFileSync(join(root, 'harness.build.json'), JSON.stringify(settings));
	return repos;
}

const claim = (target: string) => ({
	component: target.split('/').at(-1)!.replace('.svelte', ''),
	...{ target, files: [target] }
});

/** A page's plan reserves a component: its PLANNED ref on the remote. */
export const reserve = (root: string, page: string, target = brokerList) =>
	listOf(root, page).plan(claim(target));

/** The page's build of a reserved component failed: its ref says FAIL. */
export const failReserved = (root: string, page: string, target = brokerList) =>
	listOf(root, page).failed({ ...claim(target), evidence: '/evidence/BrokerList' });

/** A page's build passed a component without publishing it: its ref holds the commit. */
export async function passUnpublished(root: string, page: string, target = brokerList) {
	write(root, { [target]: '<ul>brokers</ul>\n' });
	git(root, 'commit', '-q', '-m', 'feat: land BrokerList');
	const commit = git(root, 'rev-parse', 'HEAD');
	await listOf(root, page, { ...repoConfig, publish: false }).passed({ ...claim(target), commit });
	return commit;
}

/** The batch's committed, tested component for the part, under its own name. */
export function builtStatusList(root: string) {
	write(root, { [statusList]: '<ul>broker status</ul>\n' });
	git(root, 'commit', '-q', '-m', 'feat: land BrokerStatusList');
	return git(root, 'rev-parse', 'HEAD');
}

/**
 * `harness plan shared <action> <file>` run in a checkout. The checkout is always named: a run
 * that fell back to the working directory would reach the project's real remote.
 */
export const planShared = (
	root: string,
	action: string,
	file?: string,
	options: { page?: string; alias?: string; commit?: string } = {}
) => sharedListIn(root, action, file, options);

/** What the remote holds: the list's refs, and the entries of the shared branch's file. */
export const listRefs = (repos: ListRepos) =>
	repos.refs().filter((ref) => !ref.startsWith('refs/heads/'));
export const registered = (repos: ListRepos) =>
	parseRegistryFile(git(repos.origin, 'show', `build/integration:${repoConfig.file}`));

/** The owner and status a ref's entry holds on the remote. */
export function refEntry(repos: ListRepos, ref = brokerRef) {
	const held = JSON.parse(git(repos.origin, 'show', '-s', '--format=%B', ref));
	return { owner: held.owner as string, status: held.status as string };
}

/** Write a one-part plan folder with its crop PNG bytes for `markPlanRun` tests. */
export function writeCropPlan(root: string, page: string, partName: string, bytes: Buffer) {
	const folder = `output/build-plans/${page}/run-1`;
	mkdirSync(join(root, folder), { recursive: true });
	writeFileSync(join(root, folder, 'shared-0.png'), bytes);
	return { name: page, folder, main: [], shared: [{ name: partName, image: 'shared-0.png' }] };
}
