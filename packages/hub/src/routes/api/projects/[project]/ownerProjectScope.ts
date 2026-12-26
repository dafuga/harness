import { deployedHubProject } from '../../../../lib/factories/AppsServerFactory';
import { PrototypesFactory } from '../../../../lib/factories/PrototypesFactory';
import { PrototypeBundleRepository } from '../../../../repositories/projects-sessions/PrototypeBundleRepository';
import { createAppsBucketStore } from '../../../../lib/factories/AppsServerFactory.store';
import type { ResolveOwnerProjectContext, TrustedOwnerProject } from './ownerProjectScope.types';

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const HOST_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const IPV6_HOST_RE = /^\[[0-9a-f:]+\]$/i;

const isValidHostname = (host: string): boolean => {
	if (IPV6_HOST_RE.test(host)) return true;
	return (
		host.length > 0 && host.length <= 253 && host.split('.').every((l) => HOST_LABEL_RE.test(l))
	);
};

/** Normalizes and validates plain hostnames; returns null if empty or any entry is invalid. */
export function normalizeOwnerAllowedHosts(hosts?: readonly string[]): readonly string[] | null {
	if (!hosts?.length) return null;
	const seen = new Set<string>();
	for (const raw of hosts) {
		const host = raw.trim().toLowerCase();
		if (!isValidHostname(host)) return null;
		seen.add(host);
	}
	return [...seen];
}

const isHubEnvironment = (env: string | undefined): env is 'local' | 'staging' | 'production' =>
	env === 'local' || env === 'staging' || env === 'production';

const isExactOriginUrl = (url: URL): boolean =>
	!url.username && !url.password && url.pathname === '/' && !url.search && !url.hash;

const isAllowedOriginScheme = (url: URL, env: 'local' | 'staging' | 'production'): boolean =>
	url.protocol === 'https:' ||
	(env === 'local' && url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname));

/** Extracts the validated exact origin hostname from Hub config; fails closed when absent or unsafe. */
export function hubOriginHostname(
	config: Pick<
		ResolveOwnerProjectContext['config'],
		'HARNESS_PUBLIC_ORIGIN' | 'HARNESS_ENVIRONMENT'
	>
): string | null {
	const raw = config.HARNESS_PUBLIC_ORIGIN?.trim();
	const env = config.HARNESS_ENVIRONMENT;
	if (!raw || !isHubEnvironment(env) || !URL.canParse(raw)) return null;
	const url = new URL(raw);
	if (!isExactOriginUrl(url) || !isAllowedOriginScheme(url, env)) return null;
	return normalizeOwnerAllowedHosts([url.hostname])?.[0] ?? null;
}

async function resolveFromAppsStore(
	projectId: string,
	ctx: ResolveOwnerProjectContext
): Promise<TrustedOwnerProject | null> {
	const store = createAppsBucketStore(ctx.bucket, ctx.ownerId, ctx.now);
	const project = await store.getProject(projectId);
	if (!project || project.ownerId !== ctx.ownerId || !project.revision.trim()) return null;
	const allowedHosts = normalizeOwnerAllowedHosts(project.allowedHosts);
	if (!allowedHosts) return null;
	return {
		source: 'apps-store',
		projectId: project.id,
		ownerId: ctx.ownerId,
		name: project.name,
		revision: project.revision.trim(),
		allowedHosts,
		appProject: { ...project, memberIds: [], allowedHosts }
	};
}

function resolveFromDeployedHub(
	projectId: string,
	ctx: ResolveOwnerProjectContext
): TrustedOwnerProject | null {
	const deployed = deployedHubProject(projectId, ctx.ownerId, ctx.config, ctx.hubVersion);
	if (!deployed || deployed.ownerId !== ctx.ownerId) return null;
	const allowedHosts = normalizeOwnerAllowedHosts(deployed.allowedHosts);
	if (!allowedHosts) return null;
	return {
		source: 'deployed-hub',
		projectId: deployed.id,
		ownerId: ctx.ownerId,
		name: deployed.name,
		revision: deployed.revision.trim(),
		allowedHosts,
		appProject: { ...deployed, memberIds: [], allowedHosts }
	};
}

async function resolveFromPrototypeBundle(
	projectId: string,
	ctx: ResolveOwnerProjectContext
): Promise<TrustedOwnerProject | null> {
	if (!PrototypesFactory.importProject.safeParse(projectId).success) return null;
	const host = hubOriginHostname(ctx.config);
	if (!host) return null;
	const repo = new PrototypeBundleRepository({
		bucket: ctx.bucket,
		ownerId: ctx.ownerId,
		now: () => ctx.now
	});
	try {
		const history = await repo.listRevisions(projectId);
		if (!PrototypesFactory.importRevision.safeParse(history.latestRevision).success) return null;
		return {
			source: 'prototype-bundle',
			projectId: history.project,
			ownerId: ctx.ownerId,
			name: history.name,
			revision: history.latestRevision,
			allowedHosts: [host],
			appProject: null
		};
	} catch (error) {
		if (error && typeof error === 'object' && 'code' in error && error.code === 'not-found') {
			return null;
		}
		throw error;
	}
}

/** Resolves one trusted owner project from isolated Hub CACHE sources or fails closed to null. */
export async function resolveOwnerProject(
	rawProjectId: string,
	ctx: ResolveOwnerProjectContext
): Promise<TrustedOwnerProject | null> {
	const ownerId = ctx.ownerId.trim();
	const projectId = rawProjectId.trim();
	if (!ownerId || !projectId) return null;
	const normalized: ResolveOwnerProjectContext = { ...ctx, ownerId };
	return (
		(await resolveFromAppsStore(projectId, normalized)) ??
		resolveFromDeployedHub(projectId, normalized) ??
		(await resolveFromPrototypeBundle(projectId, normalized))
	);
}
