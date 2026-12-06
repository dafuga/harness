// @harness-uid u_xba7ieg4je
export interface TrackerInfoMessage {
	id: string;
	text: string;
	by: string;
	at: string;
}

export interface TrackerUnreadInfoRow {
	item_id: string;
	hlc: string;
	text: string;
	author: string;
}

export interface TrackerInfoDigestItem {
	id: string;
	title: string;
	unread_info: TrackerInfoMessage[];
}

export interface TrackerItemForYouFields {
	unread_info?: TrackerInfoMessage[];
	info_history?: TrackerInfoMessage[];
}
