// @harness-uid u_b57gqlbs5n
export interface MessengerNotificationRecord {
	recId: number;
	app: string;
	title: string;
	subtitle: string;
	body: string;
	deliveredAtMs: number;
	threadId?: string;
}

export interface TrackerMessengerWatchAdapterConfig {
	account?: string;
	readNotifications(
		afterRecId: number,
		signal?: AbortSignal
	): Promise<readonly MessengerNotificationRecord[]>;
}
