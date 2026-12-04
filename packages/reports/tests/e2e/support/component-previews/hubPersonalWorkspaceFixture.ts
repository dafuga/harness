import type { PersonalWorkspaceProps } from '../../../../src/components/projects-sessions/hub-home/hubPersonalWorkspace.types';
import { catalogHomeView } from './hubHomeCatalogData';
import { noop } from './shared';

const at = new Date(catalogHomeView.now).toISOString();
const mockAction = async () => {};
export const trackerChatMessage = 'The export is ready for review.';

export const hubPersonalWorkspaceFixture: PersonalWorkspaceProps = {
	view: {
		...catalogHomeView,
		agents: [
			{
				id: 'cos',
				name: 'Chief of Staff',
				state: 'idle',
				sessions: 0,
				tasks: [],
				subAgents: { sessions: 0, tasks: [] },
				itemId: null,
				task: 'Review the export',
				machine: 'preview-mac',
				model: 'Codex',
				since: at,
				question: null,
				messages: [{ id: 'export-ready', text: trackerChatMessage, from: 'agent', at }]
			},
			...(catalogHomeView.agents ?? [])
		]
	},
	initialPage: 'agents',
	personal: {
		mock: true,
		scope: 'both',
		agents: [],
		drafts: [],
		replyTasks: [],
		reminders: [],
		calendarItems: [],
		chess: null,
		messages: []
	},
	actions: {
		setScope: mockAction,
		createAgent: mockAction,
		addTool: mockAction,
		addChannel: mockAction,
		removeChannel: mockAction,
		sendChat: mockAction,
		editDraft: mockAction,
		sendDraft: mockAction,
		discardDraft: mockAction
	},
	open: noop,
	send: async ({ id }) => ({ id, status: 'sent' }),
	receipt: async (id) => ({ id, status: 'sent' })
};
