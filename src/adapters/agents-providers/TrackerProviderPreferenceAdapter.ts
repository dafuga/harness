// @harness-uid u_hvqrt7mn6q
import { homedir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { loadTrackerNodeConfig } from '../../services/projects-sessions/tracker-node-service/trackerNodeConfig';
import { activePreferenceEnd } from '../../utils/agents-providers/preferredClaudeRoute';
import type {
	ActiveProviderPreference,
	ProviderPreferenceReader,
	TrackerProviderPreferenceAdapterConfig
} from './TrackerProviderPreferenceAdapter.types';

const reply = z.object({
	provider_preference: z
		.object({
			provider: z.enum(['claude', 'codex']),
			until: z.iso.datetime({ offset: true }).nullable()
		})
		.nullable()
});

/** The local Tracker's preference. Configured workers stay on Codex when Tracker cannot answer. */
export class TrackerProviderPreferenceAdapter implements ProviderPreferenceReader {
	constructor(private readonly config: TrackerProviderPreferenceAdapterConfig = {}) {}

	async claudeOnlyUntil(): Promise<string | undefined> {
		const preference = await this.active();
		return preference?.provider === 'claude' ? (preference.until ?? undefined) : undefined;
	}

	async active(): Promise<ActiveProviderPreference | undefined> {
		const node = this.node();
		if (!node) return undefined;
		try {
			const response = await this.read(node);
			if (!response.ok) throw new Error('Tracker preference is unavailable.');
			const { provider_preference: preference } = reply.parse(await response.json());
			if (!preference) return undefined;
			const indefinite = preference.provider === 'codex' && preference.until === null;
			return indefinite || activePreferenceEnd(preference.until) ? preference : undefined;
		} catch {
			return { provider: 'codex', until: null };
		}
	}

	private node() {
		try {
			return loadTrackerNodeConfig(this.config.path ?? configPath());
		} catch {
			return undefined;
		}
	}

	private read({
		apiPort,
		node,
		role
	}: ReturnType<typeof loadTrackerNodeConfig>): Promise<Response> {
		const send = this.config.fetch ?? fetch;
		return send(`http://127.0.0.1:${apiPort}/native/v1/autolaunch/preference`, {
			headers: { 'x-harness-tracker-node': node, 'x-harness-tracker-role': role },
			redirect: 'error',
			signal: AbortSignal.timeout(this.config.timeoutMs ?? 2000)
		});
	}
}

function configPath(): string {
	const configHome = process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config');
	return process.env.HARNESS_TRACKER_CONFIG ?? join(configHome, 'harness', 'tracker.json');
}

export type {
	ProviderPreferenceReader,
	TrackerProviderPreferenceAdapterConfig
} from './TrackerProviderPreferenceAdapter.types';
