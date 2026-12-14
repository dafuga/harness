export interface V12CrawlFault {
	area: string;
	url: string;
	detail: string;
}

export interface LazyImageRecord {
	url: string;
	src: string;
	elapsedMs: number;
}

export interface V12CrawlOptions {
	minFactories?: number;
	maxRoutes?: number;
	localAuthMock?: boolean;
}

export interface V12LinkCrawlReport {
	baseUrl: string;
	ok: boolean;
	routesVisited: number;
	factoryTilesVisited: number;
	directGetChecked: number;
	lazyImagesLoaded: LazyImageRecord[];
	middleClickOk: boolean;
	middleClickHeadingMs: number | null;
	comingSoonPages: string[];
	backLinksChecked: number;
	cosWidgetOk: boolean;
	browserBackOk: boolean;
	shellReloads: number;
	writeRequests: string[];
	faults: V12CrawlFault[];
}
