// @harness-uid u_g7kdpz7bel
import type { ModelChatSessionAdapter } from '../../adapters/agents-providers/AgyChatSessionAdapter.types';
import type { TrackerTaskTable } from '../../utils/agents-providers/parseTrackerModelStatus.types';
import type {
	TrackerDispatchResult,
	TrackerLaunchPick
} from '../agents-providers/TrackerDispatcherService.types';
import type { TrackerItemReadRepository } from '../../repositories/projects-sessions/TrackerItemReadRepository';
import type { TrackerPersistenceService } from './TrackerPersistenceService';
import type { TrackerWatchService } from './TrackerWatchService';
import type { TrackerMachineService } from './TrackerMachineService';
import type { TrackerBoxJobAdmin } from './tracker-recurring-service/trackerBoxJobAdmin.types';
import type { TrackerPhoneReplicaService } from './TrackerPhoneReplicaService';
import type { PhoneReplicaWriteGrant } from './tracker-phone-replica-service/PhoneReplicaWriteService.types';
import type { TrackerRunReadRepository } from '../../repositories/projects-sessions/TrackerRunReadRepository';
import type { TrackerItem } from '../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { TrackerLadderConfig } from '../../utils/agents-providers/parseTrackerModelSpec.types';
import type { TrackerItemInput } from '../../utils/projects-sessions/normalizeTrackerItemFields.types';
import type {
	TrackerItemMutationContext,
	TrackerItemSnapshot
} from '../../utils/projects-sessions/planTrackerItemMutation.types';

export interface TrackerLocalApiOptions {
	/** Opt in with a trusted fleet snapshot. Omit missing binaries and unavailable models. */
	chatNodes?: () => readonly {
		node: string;
		online: boolean;
		providers: Partial<Record<TrackerChatSession['provider'], readonly string[]>>;
	}[];
	/** Explicit local provider boundary. Never launch a model by default. */
	chatAdapter?: (row: Readonly<TrackerChatSession>) => ModelChatSessionAdapter;
	/** Record a rejected completion through the launcher that owns its run. */
	reject?(itemId: string, reason: string): Promise<TrackerDispatchResult>;
	now?: () => number;
	phoneReplica?: TrackerPhoneReplicaService;
	phoneWrite?: PhoneReplicaWriteGrant;
	manualLaunch?: boolean;
	timeZone?: string;
	runs?: TrackerRunReadRepository;
	machines?: TrackerMachineService;
	schedulePreview?(item: TrackerItem): string | null;
	/** Why a requested launch has no run yet. */
	/** The end of the operator's Claude preference while it is on, for `tracker pick`. */
	claudePreferredUntil?(): string | undefined;
	/** The end of the operator's Gemini preference while it is on, for `tracker pick`. */
	geminiPreferredUntil?(): string | undefined;
	taskTable?(): TrackerTaskTable | undefined;
	previewModel?(item: TrackerItem): TrackerLaunchPick | undefined;
	claudePreferredSince?(): number | undefined;
	launchWait?(item: TrackerItem): { computer: string; reason: string };
	recurring?: {
		role: 'hub' | 'spoke';
		history?: (id: string, limit: number) => unknown;
	};
	/** Absent unless this node is a hub that runs box jobs. */
	jobs?: TrackerBoxJobAdmin;
	watches?: TrackerWatchService;
	ladderConfig?: TrackerLadderConfig;
	validateModel?: TrackerItemMutationContext['validateModel'];
	planLaunch?(
		fields: TrackerItemInput,
		current: TrackerItemSnapshot | undefined,
		source: 'manual' | 'automatic'
	): TrackerItemInput;
}

export interface TrackerLocalApiDependencies {
	store: TrackerPersistenceService;
	items: TrackerItemReadRepository;
	options: TrackerLocalApiOptions;
}

export interface TrackerChatSession {
	id: string;
	role: 'chat' | 'cos';
	provider: 'agy' | 'claude' | 'codex';
	model: string;
	effort: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
	node: string;
	project: string | null;
	item_id: string;
	conversation_id: string | null;
	state: 'active' | 'stopped';
	created_at: number;
	updated_at: number;
}
export interface TrackerChatTurn {
	id: string;
	text: string;
	phase: 'stored' | 'delivered';
}
