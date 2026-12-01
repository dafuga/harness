import { closeServerEntry, startPackageServer } from './browserRowServer';
import type { BrowserRowSpec } from './browserRowTypes';
import type { HostState, RowServer } from './browserRowLane.types';
import { planBrowserModules } from './standInFiles';
import { standInPlugins } from './standInVitePlugin';
import type { StandInFault } from './standIns.types';

/**
 * The Vite server one row is mounted from. A row that replaces modules gets a server of its own,
 * closed after the row, so its stand-ins never reach the package server other rows share.
 */
export async function rowServer(
	host: HostState,
	unitId: string,
	spec: BrowserRowSpec,
	component: string
): Promise<RowServer | StandInFault> {
	const owner = { root: host.root, unitId, owned: host.owned(unitId), component };
	const modules = planBrowserModules(owner, spec.modules);
	if (!Array.isArray(modules)) return modules;
	if (!modules.length) {
		const entry = await host.ensureServer(spec.pkgDir);
		return { url: entry.url, faults: [], release: async () => {} };
	}
	const { plugins, faults } = standInPlugins(modules, 'modules', host.root);
	const entry = await startPackageServer(host.root, spec.pkgDir, plugins);
	return { url: entry.url, faults, release: () => closeServerEntry(entry) };
}
