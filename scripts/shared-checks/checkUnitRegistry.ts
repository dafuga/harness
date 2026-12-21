// Prototype parts that have shipped ahead of the Hub contracts export.
export const prototypeParts = {
	BuildBadge: ['projects', 'app'],
	BuildProgress: ['projects'],
	CommitBadge: ['projects', 'app'],
	CommitDiffView: ['projects'],
	HistoryList: ['projects'],
	LabelOverlayToggle: ['prototype', 'app'],
	PartInspectorSheet: ['prototype', 'app'],
	PlatformPicker: ['app', 'prototype'],
	PartDetailSheet: ['projects']
};
export const interactions: Record<string, string[]> = {
	HubComputersPage: ['pool-status'],
	LabelOverlayToggle: ['labels-on'],
	PlatformPicker: ['sheet-open'],
	PartDetailSheet: ['component-detail', 'factory-detail', 'module-detail'],
	CompareView: ['compare-open'],
	HistoryList: ['compare-open'],
	TaskCard: ['selected'],
	TaskBoard: ['list'],
	PrototypeCanvas: ['labels-on'],
	CommitDiffView: ['compare-open']
};
