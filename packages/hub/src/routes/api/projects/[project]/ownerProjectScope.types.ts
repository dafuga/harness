import type { AppsProjectRecord } from '../../../../lib/factories/AppsServerFactory.types';
import type { CommentProjectRecord } from '../../../../lib/factories/CommentsServerFactory.types';
import type { HubEnv } from '../../../../configs/development-tooling/hubEnvConfig.types';
import type { PrototypeBucket } from '../../../../repositories/projects-sessions/PrototypeBundleRepository.types';
import type { OverviewBucket } from '../../tracker-overview/trackerOverviewCache.types';

/** Bucket capabilities shared by owner Apps, Comments, and Prototype stores (Hub CACHE binding). */
export type OwnerProjectBucket = OverviewBucket & PrototypeBucket;

export type TrustedOwnerProjectSource = 'apps-store' | 'deployed-hub' | 'prototype-bundle';

/** Canonical owner-isolated project identity, revision, and host allowlist across Apps and Comments. */
export interface TrustedOwnerProject {
	readonly source: TrustedOwnerProjectSource;
	readonly projectId: string;
	readonly ownerId: string;
	readonly name: string;
	readonly revision: string;
	readonly allowedHosts: readonly string[];
	readonly appProject: AppsProjectRecord | null;
}

export interface ResolveOwnerProjectContext {
	readonly bucket: OwnerProjectBucket;
	readonly ownerId: string;
	readonly config: Pick<HubEnv, 'HARNESS_PUBLIC_ORIGIN' | 'HARNESS_ENVIRONMENT'>;
	readonly hubVersion: string;
	readonly now: number;
}

export interface EnsureOwnerCommentsOptions {
	readonly hasRelayGateway?: boolean;
}

export interface CommentProjectBuildOptions {
	readonly trusted: TrustedOwnerProject;
	readonly hasRelayGateway?: boolean;
	readonly existing?: CommentProjectRecord | null;
}
