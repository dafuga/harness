// Vite servers of the SSR worker: one cached server per package for plain rows, and a server of
// its own for each row that replaces modules, so a stand-in never reaches another row's modules.
import { resolve } from 'node:path';
import { createServer, type Plugin, type ViteDevServer } from 'vite';
import { standInPlugins } from './standInVitePlugin';
import type { RowServer, ServerRequest } from './ssrServers.types';

const servers = new Map<string, ViteDevServer>();
let isolated: (RowServer & { key: string }) | null = null;

function startServer(repoRoot: string, pkgDir: string, plugins: Plugin[]): Promise<ViteDevServer> {
	process.chdir(resolve(repoRoot, pkgDir));
	return createServer({
		server: { middlewareMode: true, watch: null },
		logLevel: 'silent',
		plugins
	});
}

export async function releaseIsolated(): Promise<void> {
	const row = isolated;
	isolated = null;
	await row?.server.close();
}

async function isolatedServer(repoRoot: string, req: ServerRequest): Promise<RowServer> {
	const modules = req.standIns!.modules;
	const key = JSON.stringify([req.pkgDir, modules]);
	// A load always starts clean; the render that follows it reuses that server, then drops it.
	if (isolated && (req.op === 'load' || isolated.key !== key)) await releaseIsolated();
	if (!isolated) {
		const { plugins, faults } = standInPlugins(
			modules,
			req.field ?? 'ssr.modules',
			resolve(repoRoot)
		);
		isolated = { key, faults, server: await startServer(repoRoot, req.pkgDir, plugins) };
	}
	return isolated;
}

export async function serverFor(repoRoot: string, req: ServerRequest): Promise<RowServer> {
	if (req.standIns?.modules.length) return isolatedServer(repoRoot, req);
	const cached = servers.get(req.pkgDir) ?? (await startServer(repoRoot, req.pkgDir, []));
	servers.set(req.pkgDir, cached);
	return { server: cached, faults: [] };
}

export async function closeServers(): Promise<void> {
	await releaseIsolated();
	for (const server of servers.values()) await server.close();
	servers.clear();
}
