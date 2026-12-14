/** Single config value for the default agent name in the chat dock (chat-model.md rule 1). */
export const DEFAULT_CHAT_AGENT_NAME = 'Chief of Staff';

export const CHAT_SHARED_BUILDING_BLOCKS = [
	'ActionButton',
	'StatusPill',
	'SourceHeader',
	'QuotedMessage',
	'RecipientRows',
	'InlineNotice',
	'UndoBar',
	'ChatCardShell'
] as const;

export type ChatSharedBlockName = (typeof CHAT_SHARED_BUILDING_BLOCKS)[number];

export interface ChatSharedCardRule {
	mode: 'enforce' | 'report-only';
	blocks: readonly ChatSharedBlockName[];
}

/** Per-card shared building block requirements (from output/ember/opus/chat-shared-parts.md). */
export const CHAT_SHARED_CARD_RULES: Readonly<Record<string, ChatSharedCardRule>> = {
	DraftReplyCard: {
		mode: 'enforce',
		blocks: [
			'ActionButton',
			'StatusPill',
			'SourceHeader',
			'QuotedMessage',
			'RecipientRows',
			'InlineNotice',
			'UndoBar',
			'ChatCardShell'
		]
	},
	DraftEditor: {
		mode: 'enforce',
		blocks: ['ActionButton', 'StatusPill', 'SourceHeader', 'QuotedMessage', 'InlineNotice']
	},
	PurchaseCard: {
		mode: 'enforce',
		blocks: ['ActionButton', 'StatusPill', 'InlineNotice', 'ChatCardShell']
	},
	WeatherCard: {
		mode: 'enforce',
		blocks: ['ActionButton', 'StatusPill', 'InlineNotice', 'ChatCardShell']
	},
	MapCard: {
		mode: 'enforce',
		blocks: ['ActionButton', 'StatusPill', 'InlineNotice', 'ChatCardShell']
	},
	PictureCard: {
		mode: 'enforce',
		blocks: ['ActionButton', 'StatusPill', 'InlineNotice', 'ChatCardShell']
	},
	AgentChat: {
		mode: 'enforce',
		blocks: ['ActionButton', 'StatusPill', 'InlineNotice']
	},
	MessageCard: {
		mode: 'enforce',
		blocks: ['ActionButton', 'StatusPill', 'InlineNotice']
	},
	AnswerOptionsCard: {
		mode: 'enforce',
		blocks: ['ActionButton', 'StatusPill', 'InlineNotice', 'ChatCardShell']
	}
};

const GENERIC_CHAT_RE = /^(?:AgentChat|MessageCard|(?:Agent|Chat|Hub)?Dock)$/i;

/** True for generic chat, renderer, and dock components that must never hardcode a specific agent name or id. */
export function isGenericChatComponent(name: string): boolean {
	return GENERIC_CHAT_RE.test(name);
}

/** Building blocks that themselves compose lower-level building blocks. */
export const CHAT_SHARED_BLOCK_DEPS: Readonly<Partial<Record<ChatSharedBlockName, readonly ChatSharedBlockName[]>>> = {
	InlineNotice: ['ActionButton'],
	UndoBar: ['ActionButton'],
	SourceHeader: ['StatusPill'],
	QuotedMessage: ['ActionButton'],
	RecipientRows: ['ActionButton'],
	ChatCardShell: []
};

const BUILDING_BLOCK_SET = new Set<string>(CHAT_SHARED_BUILDING_BLOCKS);

export function isChatSharedBuildingBlock(name: string): name is ChatSharedBlockName {
	return BUILDING_BLOCK_SET.has(name);
}

/** List every composite building block and chat card that uses `blockName` (directly or transitively) and must be rebuilt when it changes. */
export function dependentsOfChatBuildingBlock(blockName: string): {
	affectedBlocks: ChatSharedBlockName[];
	affectedCards: string[];
} {
	if (!isChatSharedBuildingBlock(blockName)) return { affectedBlocks: [], affectedCards: [] };
	const affectedBlocks = new Set<ChatSharedBlockName>();
	const queue: ChatSharedBlockName[] = [blockName];
	while (queue.length) {
		const cur = queue.pop()!;
		for (const [parent, deps] of Object.entries(CHAT_SHARED_BLOCK_DEPS) as Array<
			[ChatSharedBlockName, readonly ChatSharedBlockName[]]
		>) {
			if (deps.includes(cur) && !affectedBlocks.has(parent)) {
				affectedBlocks.add(parent);
				queue.push(parent);
			}
		}
	}
	const touched = new Set<ChatSharedBlockName>([blockName, ...affectedBlocks]);
	const affectedCards = Object.entries(CHAT_SHARED_CARD_RULES)
		.filter(([, rule]) => rule.blocks.some((b) => touched.has(b)))
		.map(([card]) => card);
	return { affectedBlocks: [...affectedBlocks], affectedCards };
}
