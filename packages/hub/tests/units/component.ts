import { scheduleProps, withState } from './componentStates';
/// <reference types="vite/client" />
import { mount, tick, type Component } from 'svelte';
import '$desktop/lib/styles/workspace.css';
import '$desktop/lib/styles/design.css';
import '../../src/lib/styles/hub.css';
import '../../src/lib/styles/hub-list.css';
import '../../src/components/shared-primitives/tasks.css';
import '../../src/components/shared-primitives/schedules.css';
import { propsFor } from './componentProps';
const modules = import.meta.glob<{ default: Component; example?: Record<string, unknown> }>([
	'../../../reports/src/components/projects-sessions/hub-home/*.svelte',
	'../../../reports/src/components/shared-primitives/SpeakButton.svelte',
	'../../src/components/projects-sessions/*.svelte',
	'../../src/components/shared-primitives/TaskBoard.svelte',
	'../../src/components/shared-primitives/ScheduleCalendar.svelte',
	'../../src/built/components/shared-primitives/LoadMeter.svelte'
]);
async function render() {
	const name = location.hash.slice(1);
	const state = new URLSearchParams(location.search).get('state') ?? 'default';
	const entry = Object.entries(modules).find(([file]) => file.endsWith('/' + name + '.svelte'));
	if (!entry) throw Error('Missing component source ' + name);
	const component = await entry[1]();
	const target = document.querySelector('main')!;
	if (['SchedulesCalendar', 'SchedulesJobs', 'ScheduleCalendar'].includes(name)) {
		document.body.classList.add('opus-tasks', 'schedules');
		target.classList.add('page');
	}
	mount(component.default, {
		target,
		props:
			scheduleProps(name, state) ??
			withState(name, component.example ?? propsFor(name, state), state)
	});
	await tick();
	await document.fonts.ready;
	target.dataset.ready = name;
}
void render();
