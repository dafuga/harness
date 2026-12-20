/** Private Tracker routes handled by the tracker-hub worker rather than SvelteKit. */
export const trackerFactoryConsumers: Record<string, string[]> = {
	BackupServerFactory: [
		'/admin/backup/run',
		'/admin/backup/status',
		'/admin/backup/verify',
		'/admin/import/snapshot'
	],
	MergesServerFactory: ['/sync/area-claim', '/sync/landing'],
	ModelsServerFactory: ['/sync/model-status', '/sync/model-status/route']
};
