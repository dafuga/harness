export interface MockCdpOptions {
	tabUrl: string;
	domHostname: string;
	debuggerUrl?: string;
	redirectDiscovery?: boolean;
	domOk?: boolean;
	domReason?: string;
	fieldCount?: number;
}
