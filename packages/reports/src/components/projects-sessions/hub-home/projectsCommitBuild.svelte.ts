import {
	derivePlatformStatuses,
	loadPartCommitSummaries,
	loadProjectCommitBuild,
	mergePartHistory
} from '$reports/lib/projects-sessions/hub-home/projectCommitBuildLoader';
import type { ProjectCommitBuildContext } from './partCommitBuild.types';

/** Reactive controller fetching /api/explore/built and /api/explore/history with safe teardown. */
export class ProjectsCommitBuildController {
	context = $state.raw<ProjectCommitBuildContext | undefined>();
	private activeProject: string | undefined;
	private controller: AbortController | undefined;
	private requestedParts = new Set<string>();
	private seq = 0;

	/** Load built status for projectId once per change; clears stale state when absent. */
	start(projectId: string | undefined, send?: typeof fetch): void {
		if (!send || !projectId) {
			this.stop();
			return;
		}
		if (projectId === this.activeProject && this.context) return;
		this.stop();
		this.activeProject = projectId;
		const id = ++this.seq;
		this.controller = new AbortController();
		void loadProjectCommitBuild(projectId, send)
			.then(({ context }) => {
				if (id !== this.seq) return;
				this.context = context;
			})
			.catch(() => {
				if (id === this.seq) this.context = undefined;
			});
	}

	/** Fetch commit summaries for visible parts not yet requested. */
	hydrateParts(partIds: readonly string[], send?: typeof fetch): void {
		if (!send || !this.context) return;
		const missing = partIds.filter((partId) => !this.requestedParts.has(partId));
		if (!missing.length) return;
		for (const partId of missing) this.requestedParts.add(partId);
		const id = this.seq;
		void loadPartCommitSummaries(missing, {
			send,
			signal: this.controller?.signal,
			onLoaded: (partId, view) => {
				if (id !== this.seq || !this.context) return;
				this.context = mergePartHistory(this.context, partId, view);
			}
		});
	}

	/** Return context enriched with derived platform commit/build badges when rows are loaded. */
	withPlatforms(
		rows: readonly { part: { id: string }; on: readonly string[] }[] | undefined
	): ProjectCommitBuildContext | undefined {
		if (!this.context) return undefined;
		if (!rows?.length) return this.context;
		const platforms = derivePlatformStatuses(this.context.parts, rows);
		return Object.keys(platforms).length ? { ...this.context, platforms } : this.context;
	}

	/** Cancel pending requests and reset state. */
	stop(): void {
		this.seq++;
		this.controller?.abort();
		this.controller = undefined;
		this.activeProject = undefined;
		this.requestedParts.clear();
		this.context = undefined;
	}
}
