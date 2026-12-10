// @harness-uid u_5hr7siszzq
export type TrackerLaunchCapability = 'muse-key';

export interface TrackerCapabilitySubject {
	id?: string | null;
	title?: string | null;
	notes?: string | null;
	brief?: string | null;
	model?: string | null;
	explicit_model?: string | null;
	notes_log?: readonly { text?: string | null }[] | null;
}
