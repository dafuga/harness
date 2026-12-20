import { channels, dad, detail } from '../../../../test/components/hub-agents-personal.fixture';
import { hubDockModel } from '../../../../src/components/projects-sessions/hub-home/hubDockModel';
import { mergedCalendarEntries } from '../../../../src/components/projects-sessions/hub-home/hubPersonalWorkspace';
import { buildCalendarWeek } from '../../../../src/lib/projects-sessions/hub-home/hubCalendarModel';
import type { HomeOutgoingDraft } from '../../../../src/components/projects-sessions/hub-home/hubHomeOutgoingDraft.types';
import type {
	HomeView,
	SendHomeChat
} from '../../../../src/components/projects-sessions/hub-home/hubHomeView.types';
import type { HubReplyTask } from '../../../../src/components/projects-sessions/hub-home/hubReplyTasks.types';
import { catalogHomeView, catalogWorkProject } from './hubHomeCatalogData';
import { chessPositionSvgDataUrl } from '../../../../src/components/projects-sessions/hub-home/hubChessImage';
import { done, noop } from './shared';
import type { PreviewCases } from './shared';

const now = catalogHomeView.now;
const scope = 'both';
const agents = catalogHomeView.agents ?? [];
const asks = catalogHomeView.openAsks ?? [];
const source = { agents, asks: [], openAsks: asks };
const calendar = mergedCalendarEntries(catalogHomeView, null);
const week = buildCalendarWeek(calendar, { selectedIso: '2026-11-20', scope, nowMs: now });
const actions = {
	setScope: done,
	createAgent: done,
	addTool: done,
	addChannel: done,
	removeChannel: done,
	sendChat: done,
	editDraft: done,
	sendDraft: done,
	discardDraft: done
};
const card = { column: 'progress', project: 'Atlas', row: catalogWorkProject.rows[0] };
const chess = {
	agentId: dad.id,
	fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
};
const chessImage = chessPositionSvgDataUrl(chess.fen) ?? '';

const staticSurfaces: PreviewCases = {
	'add-channel-dialog': {
		open: true,
		agentName: dad.name,
		availableChannels: channels,
		onSubmit: done,
		onClose: noop
	},
	'add-tool-dialog': {
		open: true,
		agentName: dad.name,
		followedSummary: 'Dad',
		existingTools: ['imessage'],
		onSubmit: done,
		onClose: noop
	},
	'agent-card': { agent: dad, scope, onOpenChat: noop },
	'agent-detail-page': {
		agent: detail,
		onBack: noop,
		onOpenChat: noop,
		onAddTool: noop,
		onAddChannel: noop,
		onRemoveChannel: done
	},
	'area-tag': { area: 'personal', scope },
	'calendar-item-row': { item: week.selectedDayItems[0], scope, onComplete: done },
	'calendar-page': {
		entries: calendar,
		now,
		scope,
		onCreateReminder: done,
		onCompleteReminder: done
	},
	'calendar-phone': {
		title: 'November 2026',
		week,
		scope,
		onPick: noop,
		onShift: noop,
		onNewReminder: noop,
		onComplete: done
	},
	'image-card': {
		src: chessImage,
		alt: 'Start of the family chess game',
		title: 'Current position',
		caption: 'Start of the family chess game'
	},
	'personal-agents-view': {
		agents: [dad],
		scope,
		onOpenChat: noop,
		onSelectDetail: noop,
		onClearDetail: noop,
		actions
	}
};

function boardSurfaces(
	view: HomeView,
	send: SendHomeChat,
	receipt: (id: string) => ReturnType<SendHomeChat>
): PreviewCases {
	return {
		dock: { source, now, send, receipt },
		'dock-chat': { agent: agents[0], asks, now, send, receipt },
		'dock-list': { model: hubDockModel(source, now), now, pick: noop },
		'dock-pick': { agents, pick: noop },
		'home-agents-section': { agents, view, open: noop, send, receipt },
		'home-board': { view, open: noop, send, receipt },
		'home-board-card': { card, now, show: noop },
		'home-board-cards': { cards: [card], label: 'In progress', now, show: noop },
		'home-board-detail': { card, now, send, receipt, close: noop, askChief: noop },
		'home-board-nav': { open: noop },
		'home-board-strip': {
			view,
			live: view.computers?.snapshot?.liveOverview,
			open: noop,
			showColumn: noop
		},
		'home-computer-detail': {
			machine: {
				name: 'Desk Mac',
				resources: { ramAvailableMB: 8192, ramTotalMB: 16384, cores: 8, loadOne: 2 }
			},
			close: noop
		}
	};
}

function replySurfaces(
	view: HomeView,
	draft: HomeOutgoingDraft,
	send: SendHomeChat,
	receipt: (id: string) => ReturnType<SendHomeChat>
): PreviewCases {
	const task: HubReplyTask = {
		id: draft.id,
		area: 'work',
		title: 'Confirm the delivery window',
		agent: { id: 'atlas', label: 'Atlas' },
		received: { from: 'Morgan', channel: 'Email', at: '10:00', text: 'Does Friday at noon work?' },
		history: [{ at: '10:05', text: 'Atlas drafted the reply' }]
	};
	const replyPairs = [{ task, draft, area: task.area }];
	return {
		'personal-board-view': {
			view,
			scope,
			replyPairs,
			open: noop,
			send,
			receipt,
			onOpenChat: noop,
			actions
		},
		'personal-chat-overlay': {
			agent: dad,
			drafts: [draft],
			chess,
			onSendMessage: done,
			onOpenDetail: noop,
			onClose: noop,
			draftActions: { send: done, discard: done, edit: done }
		},
		'personal-workspace': { view, actions, open: noop, send, receipt },
		'reply-detail': {
			task,
			draft,
			scope,
			onEdit: done,
			onSend: done,
			onDiscard: done,
			onOpenChat: noop,
			onClose: noop
		},
		'reply-list-card': { task, draft, scope, open: noop, send: done },
		'send-card': { draft, send: done, discard: done, edit: done },
		'draft-card': { draft, send: done, discard: done, edit: done }
	};
}

export function hubHomeSurfaceFixtures(
	view: HomeView,
	draft: HomeOutgoingDraft,
	send: SendHomeChat,
	receipt: (id: string) => ReturnType<SendHomeChat>
): PreviewCases {
	return {
		...staticSurfaces,
		...boardSurfaces(view, send, receipt),
		...replySurfaces(view, draft, send, receipt)
	};
}
