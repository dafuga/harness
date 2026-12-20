import { z } from 'zod';
import type {
	CompareCommentInput,
	CompareFactoryErrorCode,
	ComparePrototypeVersionInput
} from './CompareFactory.types';

const SHA256_HEX = z.string().regex(/^[a-f0-9]{64}$/);
const HEALTH_ENUM = z.enum(['healthy', 'degraded', 'unhealthy', 'asleep', 'not-live', 'unknown']);

/** Real AppsServerFactory GET /api/projects/[project]/apps envelope. */
export const APPS_LIST_SCHEMA = z.object({
	projectId: z.string().trim().min(1),
	revision: z.string().trim().min(1),
	environmentsInOrder: z.array(
		z.object({
			order: z.number().int().nonnegative(),
			environment: z.string().trim().min(1),
			address: z.string().nullable(),
			version: z.string(),
			health: HEALTH_ENUM,
			live: z.boolean(),
			asleep: z.boolean(),
			secureBrowser: z.boolean()
		})
	),
	byEnvironment: z
		.record(
			z.string(),
			z.object({ address: z.string().nullable(), version: z.string(), health: HEALTH_ENUM })
		)
		.optional()
});

/** Exact GET /api/projects/[project]/apps/builds schema aligned with jkp805. */
export const APPS_BUILDS_SCHEMA = z.object({
	projectId: z.string().trim().min(1),
	revision: z.string().trim().min(1),
	builds: z.array(
		z.object({
			version: z.string().trim().min(1),
			commit: z.string().trim().min(1),
			builtAt: z.string().trim().min(1),
			note: z.string(),
			openable: z.boolean(),
			unavailableReason: z.string().nullable().optional(),
			nearestOpenableVersion: z.string().nullable().optional(),
			environments: z.array(z.string()).default([])
		})
	)
});

/** Exact POST /api/projects/[project]/apps/builds/[version]/open response schema aligned with jkp805. */
export const BUILD_OPEN_INTENT_SCHEMA = z.object({
	intent: z.object({
		action: z.literal('open'),
		method: z.literal('POST'),
		endpoint: z.string().trim().min(1),
		projectId: z.string().trim().min(1),
		version: z.string().trim().min(1),
		commit: z.string().nullable().default(null),
		address: z.string().nullable().default(null),
		expectedRevision: z.string().trim().min(1),
		currentRevision: z.string().trim().min(1),
		idempotencyKey: z.string().trim().min(1),
		replayed: z.boolean(),
		typedIntentOnly: z.literal(true),
		liveCall: z.literal(false),
		executedProductionAction: z.literal(false)
	})
});

/** Real CommentsServerFactory GET /api/projects/[project]/comments envelope. */
export const COMMENTS_LIST_SCHEMA = z.object({
	comments: z.array(
		z.object({
			id: z.string().trim().min(1),
			projectId: z.string().trim().min(1).optional(),
			partId: z.string().optional(),
			pageId: z.string().optional(),
			versionId: z.string().optional(),
			authorId: z.string().optional(),
			authorKind: z.enum(['person', 'agent']).optional(),
			body: z.string().optional(),
			revision: z.string().optional(),
			visible: z.boolean().optional(),
			createdAt: z.string().optional(),
			status: z.enum([
				'waiting',
				'work',
				'working',
				'updated',
				'answered',
				'done',
				'ok',
				'resolved'
			]),
			comparedWith: z.string().nullable().optional(),
			readyVersion: z.string().nullable().optional(),
			finalVersion: z.string().nullable().optional(),
			waitingForOk: z.boolean().optional()
		})
	),
	replies: z.array(z.unknown()).optional()
});

/** Exact GET /api/prototypes/imports?project=<slug>&history=1 schema aligned with 90qx8d. */
export const PROTOTYPE_HISTORY_SCHEMA = z.object({
	project: z.string().trim().min(1),
	name: z.string().trim().min(1),
	latestRevision: SHA256_HEX,
	revisions: z.array(
		z.object({
			revision: SHA256_HEX,
			name: z.string().trim().min(1).optional(),
			importedAt: z.string().nullable().optional(),
			bytes: z.number().int().nonnegative().optional(),
			latest: z.boolean(),
			commentCount: z.number().int().nonnegative().optional()
		})
	)
});

export const PROTOTYPE_LATEST_SCHEMA = z.object({
	project: z.string().trim().min(1),
	name: z.string().trim().min(1),
	revision: SHA256_HEX
});

export function compareHttpFailure(
	status: number,
	fallback: string
): { reason: CompareFactoryErrorCode; message: string } {
	if (status === 401 || status === 403 || status === 404) {
		return { reason: 'UNAUTHORIZED_ACCESS', message: 'Project or version is not accessible.' };
	}
	if (status === 409) {
		return { reason: 'REVISION_CONFLICT', message: 'Revision changed; reload and retry.' };
	}
	return { reason: 'UNAVAILABLE', message: fallback };
}

export function mapPrototypeHistory(
	raw: unknown
): { latestRevision: string; versions: readonly ComparePrototypeVersionInput[] } | null {
	const history = PROTOTYPE_HISTORY_SCHEMA.safeParse(raw);
	if (history.success) {
		const { project, name, latestRevision, revisions } = history.data;
		return {
			latestRevision,
			versions: revisions.map((entry) => ({
				planId: project,
				planTitle: name,
				version: entry.revision.slice(0, 7),
				revision: entry.revision,
				latest: entry.latest,
				note: entry.latest ? 'Latest version' : (entry.importedAt ?? 'Earlier revision')
			}))
		};
	}
	const latest = PROTOTYPE_LATEST_SCHEMA.safeParse(raw);
	if (!latest.success) return null;
	const { project, name, revision } = latest.data;
	return {
		latestRevision: revision,
		versions: [
			{
				planId: project,
				planTitle: name,
				version: revision.slice(0, 7),
				revision,
				latest: true,
				note: 'Latest version'
			}
		]
	};
}

export function mapCompareComments(raw: unknown): readonly CompareCommentInput[] {
	const parsed = COMMENTS_LIST_SCHEMA.safeParse(raw);
	if (!parsed.success) return [];
	return parsed.data.comments
		.filter((c) => c.visible !== false)
		.map((c) => ({
			id: c.id,
			status: c.status,
			comparedWith: c.comparedWith ?? null,
			readyVersion: c.readyVersion ?? null,
			finalVersion: c.finalVersion ?? null,
			version: c.versionId ?? null,
			waitingForOk: c.waitingForOk
		}));
}
