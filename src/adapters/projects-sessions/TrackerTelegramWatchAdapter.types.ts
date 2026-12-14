// @harness-uid u_qrz4qfkujb

/** Text and metadata only, normalized from a read-only Telegram history entry. */
export interface TelegramWatchMessage {
	chatId: string;
	messageId: number;
	senderId: string;
	replyToMessageId?: number;
	outgoing?: boolean;
	receivedAt: number;
	text: string;
}

export interface TelegramHistoryRequest {
	account: string;
	chatId: string;
	afterMessageId: number;
	sinceMs: number;
}

/** Bind one named account to its own numeric user ID. No default or live transport. */
export interface TrackerTelegramWatchAdapterConfig {
	account: string;
	selfId: string;
	/** Return complete history since registration above the exclusive ID, or reject on partial reads.
	 * Use non-consuming history (including older pages), never a shared getUpdates offset. */
	readHistory(
		request: TelegramHistoryRequest,
		signal?: AbortSignal
	): Promise<readonly TelegramWatchMessage[]>;
}
