// @harness-uid u_zagiz2bcfz
export interface RememberSettings {
	format: 'json' | 'text';
}

export interface DeviceStore {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
}

/** Called inside the guard, because reaching storage can itself throw. */
export type OpenDeviceStore = () => DeviceStore | null | undefined;
