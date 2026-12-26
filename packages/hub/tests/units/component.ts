import { scheduleProps, withState } from './componentStates';
/// <reference types="vite/client" />
import { mount, tick, type Component } from 'svelte';
import '$desktop/lib/styles/workspace.css';
import '$desktop/lib/styles/design.css';
import '../../src/lib/styles/hub.css';
import '../../src/lib/styles/hub-list.css';
import '../../src/components/shared-primitives/tasks.css';
import '../../src/components/shared-primitives/schedules.css';
import '$reports/lib/styles/hub-home/personal-shell.css';
import '$reports/lib/styles/hub-home/personal-shell-scope.css';
import '$reports/lib/styles/hub-home/personal-shell-responsive.css';
import '$reports/lib/styles/hub-home/opus-shell.css';
import '$reports/lib/styles/hub-home/opus-home.css';
import '$reports/lib/styles/hub-home/settings-page.css';
import { propsFor } from './componentProps';
const modules = import.meta.glob<{ default: Component; example?: Record<string, unknown> }>([
	'../../../reports/src/components/projects-sessions/hub-home/*.svelte',
	'../../../reports/src/components/shared-primitives/SpeakButton.svelte',
	'../../src/components/projects-sessions/*.svelte',
	'../../src/components/shared-primitives/TaskBoard.svelte',
	'../../src/components/shared-primitives/ScheduleCalendar.svelte',
	'../../src/built/components/shared-primitives/LoadMeter.svelte'
]);
// Match the available space in the app canvas, history drawer and chat column.
function shellContainer(target: HTMLElement, name: string) {
	const phone = window.innerWidth <= 640;
	const holder = document.createElement('div');
	holder.style.maxWidth = '100%';
	if (name !== 'MessageBubble') target.style.padding = '0';
	if (name === 'AppWindow') {
		holder.style.display = 'grid';
		holder.style.width = '100%';
		holder.style.minHeight = phone ? '669px' : window.innerWidth <= 960 ? '1023px' : '729px';
	} else if (name === 'CommitDiffView') {
		holder.style.width = phone ? '390px' : '439px';
		holder.style.boxSizing = 'border-box';
		holder.style.padding = phone ? 'var(--hx-space-12)' : 'var(--hx-space-16)';
	} else {
		holder.style.width = phone ? '308px' : '311px';
	}
	target.appendChild(holder);
	return holder;
}

async function render() {
	const name = location.hash.slice(1);
	const state = new URLSearchParams(location.search).get('state') ?? 'default';
	const entry = Object.entries(modules).find(([file]) => file.endsWith('/' + name + '.svelte'));
	if (!entry) throw Error('Missing component source ' + name);
	const component = await entry[1]();
	const target = document.querySelector('main')!;
	const hubContentParts = new Set(['PlanCard', 'EmptyMessage', 'PageHeader']);
	const hubShellParts = new Set([
		'PlanCard',
		'StatusLabel',
		'EmptyMessage',
		'QuotaMeter',
		'PageHeader',
		'SearchWindow',
		'AgentCard',
		'SettingRow',
		'ScopeSwitch',
		'ListRow',
		'ListGroup'
	]);
	// In the app every part sits inside the Hub shell, which sets its colours. AppShell draws its own.
	if (name !== 'AppShell') {
		document.body.classList.add('hs-shell');
		document.body.dataset.harnessComponent = 'app-shell';
		document.body.style.display = 'block';
		document.body.style.minHeight = '0';
	}
	if (hubShellParts.has(name) && name !== 'StatusLabel' && name !== 'ScopeSwitch')
		target.classList.add('oh-page');
	if (hubContentParts.has(name)) {
		target.style.boxSizing = 'content-box';
		target.style.maxWidth = '1168px';
	}
	let mountTarget: HTMLElement = target;
	if (name === 'AgentCard') {
		const holder = document.createElement('div');
		holder.style.width = window.innerWidth <= 640 ? '358px' : '380px';
		holder.style.display = 'grid';
		if (window.innerWidth > 640) holder.style.minHeight = '278px';
		target.appendChild(holder);
		mountTarget = holder;
	} else if (name === 'SettingRow') {
		target.classList.add('settings');
		const holder = document.createElement('div');
		holder.className = 'oh-group';
		holder.style.width = window.innerWidth <= 640 ? '328px' : '686px';
		holder.style.padding = '0';
		holder.style.border = '0';
		holder.style.background = 'var(--hx-color-surface)';
		target.appendChild(holder);
		mountTarget = holder;
	} else if (name === 'ScopeSwitch') {
		document.body.classList.add('opus-tasks');
		const holder = document.createElement('div');
		holder.className = 'head';
		holder.style.display = 'inline-flex';
		target.appendChild(holder);
		mountTarget = holder;
	} else if (name === 'ListRow') {
		document.body.classList.add('opus-tasks', 'schedules');
		const holder = document.createElement('div');
		holder.className = 'card';
		holder.style.width = window.innerWidth <= 640 ? '328px' : '543px';
		holder.style.padding = '0';
		holder.style.border = '0';
		holder.style.background = 'transparent';
		target.appendChild(holder);
		mountTarget = holder;
	} else if (name === 'QuotaMeter') {
		const holder = document.createElement('div');
		if (window.innerWidth <= 640) {
			holder.className = 'oq-phone';
			holder.style.display = 'inline-flex';
		} else {
			holder.className = 'hs-nav-tail';
			holder.style.width = '191px';
			holder.style.borderTop = '0';
			holder.style.paddingTop = '0';
		}
		target.appendChild(holder);
		mountTarget = holder;
	} else if (['AppWindow', 'CommitDiffView', 'MessageBubble'].includes(name)) {
		mountTarget = shellContainer(target, name);
	}
	if (['SchedulesCalendar', 'SchedulesJobs', 'ScheduleCalendar', 'PageHeader'].includes(name)) {
		document.body.classList.add('opus-tasks', 'schedules');
		target.classList.add('page');
	}
	mount(component.default, {
		target: mountTarget,
		props:
			scheduleProps(name, state) ??
			withState(name, component.example ?? propsFor(name, state), state)
	});
	await tick();
	await document.fonts.ready;
	target.dataset.ready = name;
}
void render();
