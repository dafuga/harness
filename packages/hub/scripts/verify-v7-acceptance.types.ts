export interface CliArgs {
	baseUrl: string;
	deployDoc: string;
	picturesDir?: string;
	storageState?: string;
	cookieEnv?: string;
	localAuthMock: boolean;
	json: boolean;
}

export interface ViewportSpec {
	readonly name: string;
	readonly width: number;
	readonly height: number;
}

export interface ShotRecord {
	label: string;
	file: string;
}

export const VIEWPORTS: readonly ViewportSpec[] = [
	{ name: 'desktop', width: 1440, height: 900 },
	{ name: 'tablet', width: 768, height: 1024 },
	{ name: 'phone', width: 390, height: 844 }
] as const;

export const CHROME_OVERLAP_VIEWPORTS: readonly ViewportSpec[] = [
	{ name: 'desktop', width: 1440, height: 900 },
	{ name: 'tablet', width: 768, height: 1024 },
	{ name: 'phone-390', width: 390, height: 844 },
	{ name: 'phone-360', width: 360, height: 800 },
	{ name: 'phone-320', width: 320, height: 640 }
] as const;
