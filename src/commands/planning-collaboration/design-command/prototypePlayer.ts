import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { builtinFactoryRoot } from '../../development-tooling/factory-command/factoryRunLoad';
import type { PrototypeDesign } from './prototypeSchema';
import { conversations } from './prototypeTemporal';

const playerStyles = `
#playback{color-scheme:dark;margin:20px auto;--tlp-height:clamp(340px,49vh,530px);--tlp-accent:#ffcb32;--tlp-on-accent:#211900;--tlp-soft:#373125;--tlp-bg:#222;--tlp-line:#393836;--tlp-mute:#bcbab6}
#playback[data-kind=call]{--tlp-accent:#8ee6c5;--tlp-on-accent:#102e27;--tlp-soft:#18322d}
#playback button{border-radius:12px}
#playback button:hover{color:inherit}
#playback .tlp-play:hover{color:var(--tlp-on-accent)}
.scene{display:flex;flex-direction:column;background:linear-gradient(155deg,#363438,#19191c);padding:clamp(18px,3vw,42px);gap:13px;align-items:center;text-align:center;min-height:260px;overflow:auto;overflow-wrap:anywhere;justify-content:safe center}
[data-kind=call] .scene{background:linear-gradient(150deg,#21463d,#10201f)}
[data-kind=chat] .scene .line{padding:15px 18px;border-radius:20px 20px 20px 3px;background:#484649;text-align:left}
[data-kind=chat] .scene[data-side=guest] .line{background:#5c4923;border-radius:20px 20px 3px 20px}
[data-kind=video] .scene{background:linear-gradient(145deg,#343e67,#181925)}
.scene .phase{color:var(--tlp-accent);font-weight:600}
.scene .portrait{border-radius:50%;background:var(--tlp-soft);border:1px solid var(--tlp-accent);color:var(--tlp-accent);font-size:30px;display:grid;place-items:center;width:76px;flex:0 0 76px}
.scene .line{font-size:clamp(17px,1.6vw,24px);line-height:1.32;max-width:32ch}
.scene .speaker{font-weight:600}.scene .stamp{font-variant-numeric:tabular-nums;color:var(--tlp-mute)}
.scene .note:not(:empty){border-radius:12px;background:#ffffff18;padding:8px 14px}
@container tlp (max-width:720px){#playback .tlp-pick button{flex:1 0 46%;overflow-wrap:anywhere}.scene{gap:6px;min-height:200px}.scene .portrait{width:46px;flex-basis:46px;font-size:20px}}
`;

export const playerHost = `
let player,playingPage;
function playback(active){
 const root=$('playback');
 if(!root||active===playingPage)return;
 player?.destroy();player=null;playingPage=active;root.hidden=!active;
 if(!active)return;
 const scenes=TimelinePlayer.read(active.id);
 for(const scene of scenes){
 const problems=TimelinePlayer.validate(scene);
 if(problems.length)throw new Error(problems.join(', '));
 }
 const stage=document.createElement('div');stage.className='scene';
 const phase=el(stage,'div','','phase'), portrait=el(stage,'div','','portrait'),speaker=el(stage,'div','','speaker');
 const line=el(stage,'div','','line'),note=el(stage,'div','','note'),stamp=el(stage,'div','','stamp');
 player=TimelinePlayer.mount(root,scenes,{stage,
 onState(state,step,c){
 root.dataset.kind=c.conversation.summary;
 stage.dataset.side=step.who||"event";const who=c.conversation.speakers[step.who]?.name||(c.conversation.summary==='call'?c.conversation.speakers.guest.name:c.conversation.title);
 phase.textContent=c.end?.label||state;portrait.textContent=who.split(/\\s+/).slice(0,2).map(w=>w[0]).join('').toUpperCase();
 speaker.textContent=who;line.textContent=step.text;
 },
 onOverlays(list){note.textContent=list.map(o=>o.id).join(' · ')},
 onTime(t,c){
 const time=c.conversation.media?c.media.time:t;
 stamp.textContent=(c.conversation.media?(c.media.hold?'Paused · ':'Video · '):'')+Math.floor(time/60)+':'+String(Math.floor(time%60)).padStart(2,'0');
 }
 });
}
`;

export function playerAssets(design: PrototypeDesign) {
	const pages = design.pages.filter((page) => page.timeline);
	if (!pages.length) return '';
	const asset = (ext: string) =>
		readFileSync(
			join(builtinFactoryRoot(), 'designs/prototype-player/1.0.0/timeline-player.' + ext),
			'utf8'
		);
	const sets = pages.map((page) => {
		const data = JSON.stringify(conversations(page)).replaceAll('<', '\\u003c');
		return `<script type="application/json" data-player-version="1.0.0" data-temporal-design="${page.id}">${data}</script>`;
	});
	return `<style>${asset('css')}${playerStyles}</style>${sets.join('')}<script>${asset('js')}</script>`;
}
