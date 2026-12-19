// @harness-uid u_ml4ywelmib
import type { ModuleProjectStatus, ModuleStatus } from './moduleStatus.types';

const number = new Intl.NumberFormat('en-US');
const label = (value: number | null) => (value === null ? 'unknown' : number.format(value));

export function formatModuleStatus(status: ModuleStatus) {
	return status.projects.map(formatProject).join(' | ');
}

function formatProject(row: ModuleProjectStatus) {
	const name = row.project === 'harness' ? 'Harness' : 'Harbor';
	const { contracts, modules } = row;
	if (!contracts || !modules) return `${name}: main or plan unavailable`;
	const rates = row.lastHour
		.map(({ device, built }) => `${device ?? 'unattributed'} ${label(built)}/h`)
		.join(', ');
	const eta = row.etaHours === null ? 'unknown' : `${Math.ceil(row.etaHours * 10) / 10}h`;
	const unscoped = row.unscoped ? `, ${row.unscoped} parent modules awaiting breakdown` : '';
	const gaps = row.queuesUnavailable ? `, ${row.queuesUnavailable} queues unreadable` : '';
	return [
		`${name}: ${label(row.total)} planned${unscoped}`,
		`contracts ${label(contracts.written)} written / ${label(contracts.reviewed)} reviewed / ${label(contracts.missing)} missing / ${label(contracts.exempt)} exempt`,
		`modules ${label(modules.built)} built / ${label(modules.landed)} landed / ${label(modules.failed)} failed / ${label(modules.queued)} queued / ${label(modules.running)} running`,
		`last hour ${rates || 'device data unavailable'}${gaps}`,
		`${row.unscoped ? 'scoped ETA' : 'ETA'} ${eta}`
	].join(' · ');
}
