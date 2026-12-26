// @harness-uid u_bl6xl2h4a3
import type { Item, Attempt } from './trackerAreaCommands.types';
import { z } from 'zod';
import { createTrackerSpokeRequester } from '../TrackerSpokeSyncService';
import type { TrackerNativeRuntimeOptions } from '../TrackerNativeRuntimeService.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import {
	areaClaim,
	areaDecision,
	trackerAreaAuthority
} from '../tracker-hub-sync/trackerAreaClaim';
import type { AreaDecision } from '../tracker-hub-sync/trackerAreaClaim.types';
import { TrackerHostProcessError } from '../../../adapters/projects-sessions/tracker-host-process-adapter/TrackerHostProcessError';
import {
	landingDecision,
	landingRequest,
	trackerLandingAuthority
} from '../tracker-hub-sync/trackerLandingQueue';
import { trackerAreaInventory } from './trackerAreaInventory';
import { guardWorkflowEditsBeforePush, workflowFilesInPaths } from './trackerWorkflowPushGuard';

const claimRequest = z.strictObject({
	id: z.string(),
	areas: areaClaim.shape.areas.min(1),
	mode: areaClaim.shape.mode,
	run: z.int().positive().optional(),
	session: z.string().regex(/^[a-f0-9]{64}$/)
});
function authorityPort(store: TrackerPersistenceService, options: TrackerNativeRuntimeOptions) {
	const owns = (job: string) =>
		options.role === 'hub' && (!options.ownsJob || options.ownsJob(job));
	const post = hubSender(store, options);
	const claim = owns('claims') ? trackerAreaAuthority(store) : undefined;
	const landing = owns('landing') ? trackerLandingAuthority(store, options.now) : undefined;
	return {
		claim: async (input: unknown) => {
			if (claim) return claim(input, store.node);
			if (!post) throw new TrackerHostProcessError('This computer has no Tracker hub link');
			return areaDecision.parse(await post('area-claim', input));
		},
		landing: async (input: unknown) => {
			if (landing) return landing(input, store.node);
			if (!post) return { allowed: false, reason: 'Waiting for the Tracker hub authority' };
			return landingDecision.parse(await post('landing', input));
		}
	};
}
function hubSender(store: TrackerPersistenceService, options: TrackerNativeRuntimeOptions) {
	const hub = (options.fleetLinks ?? options.links)?.find(({ link }) => (link ?? 'hub') === 'hub');
	if (!hub) return undefined;
	const send = createTrackerSpokeRequester({
		...hub,
		store,
		transport: (r) => hub.transport(r, AbortSignal.timeout(10000))
	});
	return (kind: 'area-claim' | 'landing', input: unknown) =>
		send({ method: 'POST', pathAndQuery: '/sync/' + kind, body: JSON.stringify(input) }, 10000);
}
const unchecked =
	'Chief of Staff: verify the checkout and Tracker hub; declared areas were not checked or recorded';
function unrecorded(reason: string, warnings: string[] = []): AreaDecision {
	return { allowed: true, recorded: false, reason, warnings };
}
function missingCheckoutError(error: unknown): boolean {
	const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
	return (
		code === 'ENOENT' ||
		(error instanceof TrackerHostProcessError && error.message === 'Checkout is unavailable')
	);
}

function areaFallback(
	options: TrackerNativeRuntimeOptions,
	found: readonly string[],
	error?: unknown
): AreaDecision {
	const warnings = [...found, unchecked];
	if (missingCheckoutError(error))
		return {
			allowed: false,
			recorded: false,
			reason: 'Tracker repository checkout is unavailable on this computer',
			warnings
		};
	if (options.ownsJob && !options.ownsJob('claims'))
		return {
			allowed: false,
			recorded: false,
			reason: 'Waiting for the Tracker hub area check',
			warnings
		};
	return unrecorded('Area overlap was not fully checked', warnings);
}

async function workflowClaimBlock(
	repoPath: string,
	extra: string[],
	mode: 'release' | 'replace' | undefined,
	options: TrackerNativeRuntimeOptions
): Promise<AreaDecision | undefined> {
	if (mode === 'release' || !workflowFilesInPaths(extra).length) return undefined;
	const guard = await guardWorkflowEditsBeforePush({
		cwd: repoPath,
		files: extra,
		trustedMetadata: options.hostEffects?.launch?.capabilities?.workflowPush
	});
	return guard.allowed
		? undefined
		: { allowed: false, recorded: false, reason: guard.reason, warnings: [] };
}

/** A fenced launch cannot substitute its local journal for the remote claim owner. */
function claimInspector(
	options: TrackerNativeRuntimeOptions,
	claim: ReturnType<typeof authorityPort>['claim'],
	history: (id: string) => string
) {
	const routes = Object.entries(options.hostEffects?.launch?.repositories ?? {});
	return async (
		item: Item,
		attempt: Attempt,
		extra: string[] = [],
		mode?: 'release' | 'replace'
	) => {
		const project = item.project ?? item.agent ?? undefined;
		const route = project
			? routes.find(([key]) => key.toLowerCase() === project.toLowerCase())
			: routes.find(([, route]) => route.repo === item.repo);
		if (!route) return unrecorded('Operations workdir has no repository claim');
		const blocked = await workflowClaimBlock(route[1].repo, extra, mode, options);
		if (blocked) return blocked;
		const found: string[] = [];
		try {
			const { repo, areas, inferred, warnings } = await trackerAreaInventory(
				route[1],
				[item.title, item.notes, history(item.id)].join('\n'),
				AbortSignal.timeout(30000),
				{ project: route[0], extra }
			);
			found.push(...warnings);
			const request = {
				repo,
				areas: extra.length ? extra : areas,
				mode,
				inferred,
				project: route[0],
				id: item.id,
				...attempt
			};
			const decision = await claim(request);
			return { ...decision, warnings: [...found, ...decision.warnings] };
		} catch (error) {
			return areaFallback(options, found, error);
		}
	};
}
export function trackerAreaCommands(
	store: TrackerPersistenceService,
	options: TrackerNativeRuntimeOptions
) {
	const authority = authorityPort(store, options);
	const journal = store.database.prepare(
		'SELECT text FROM item_notes WHERE item_id=? ORDER BY hlc'
	);
	const history = (id: string) =>
		(journal.all(id) as { text: string }[])
			.map((n) => n.text)
			.filter(
				(text) =>
					!/^(Area claim on |watchdog |auto-launch |Confirmed run stop|Landing [\w.-]+\/)/i.test(
						text
					)
			)
			.join('\n');
	const inspect = claimInspector(options, authority.claim, history);
	const items = new TrackerItemReadRepository(store.database);
	return {
		history,
		inspect,
		commands: {
			async landing(input: unknown) {
				const req = landingRequest.parse(input);
				if (req.id) req.id = items.resolve(req.id).id;
				return authority.landing(req);
			},
			async claim(input: unknown) {
				const req = claimRequest.parse(input);
				const item = items.resolve(req.id);
				const run = req.run
					? (store.database
							.prepare(
								"SELECT auto_token AS token, attempt FROM runs WHERE id=? AND item_id=? AND state IN ('queued','running','verifying')"
							)
							.get(req.run, item.id) as Attempt | undefined)
					: undefined;
				if (req.run && !run) return { allowed: false, reason: 'run does not own this item' };
				const decision = await inspect(
					{ ...item, title: item.title ?? '' },
					run ?? { token: 'manual:' + req.session, attempt: 1 },
					req.areas,
					req.mode
				);
				// A claim command succeeds only when its paths are actually held.
				return {
					allowed: decision.allowed && decision.recorded,
					reason: [decision.reason, ...decision.warnings].join('\n')
				};
			}
		}
	};
}
