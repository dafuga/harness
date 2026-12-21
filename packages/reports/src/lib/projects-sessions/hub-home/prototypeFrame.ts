const PROTOTYPE_CSP =
	"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data: blob:; media-src data: blob:; connect-src 'none'; frame-src 'none'; child-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
const DESIGN_ONLY_HIDE_STYLE =
	'<style data-harness-design-only>[data-design-only]:not([data-design-only="false"]),.made[aria-label="How this page is made"],.page-contracts,#pvlb,[data-m~="LabelOverlayToggle"],[data-part="LabelOverlayToggle"],[data-a="pvlbl"],button.mut:is([data-a="part:Harness:AppPage"],[data-a="part:Harness:PrototypePage"]){display:none!important}</style>';
const DESIGN_MODE_ENABLE_SCRIPT =
	"<script data-harness-design-mode>document.documentElement.dataset.designModeHost='1';document.documentElement.dataset.designMode='1';if(!location.hash)location.hash='#design';</script>";

export function withDesignModeParam(
	url: string,
	enabled: boolean,
	mode: 'query' | 'hash' = 'query'
): string {
	const parsed = new URL(url, 'https://preview.local');
	if (mode === 'hash') {
		const isDesignHash = /(?:^|#)design$/i.test(parsed.hash);
		if (enabled && !parsed.hash) parsed.hash = 'design';
		else if (!enabled && isDesignHash) parsed.hash = '';
	} else if (enabled) {
		parsed.searchParams.set('design', '1');
	} else {
		parsed.searchParams.delete('design');
	}
	return /^[a-z]+:/i.test(url)
		? parsed.toString()
		: `${parsed.pathname}${parsed.search}${parsed.hash}`;
}

// Older Hub artifacts declare AppShell among common components. Give the
// existing part a named layout link, including on nested and signed-out pages.
export function describeHubLayout(html: string) {
	if (
		!html.includes('AppShell:CO(') ||
		!html.includes('const made=n=>') ||
		html.includes('data-layout-part=')
	)
		return html;
	return html
		.replace(
			"AppShell:CO('Menu and page frame','The menu, the page area, the side panel and the chat button. Every page sits inside it.'",
			"AppShell:CO('Layout (AppShell)','One page content slot. Owns title, search, quota meter, avatar, phone tabs, desktop side navigation, bell, chat, padding and safe areas. Signed-out pages omit account controls.'"
		)
		.replace(
			'<div class="mgc">',
			'<div class="mgc"><button type="button" class="chip" data-layout-part="AppShell" data-a="part:Harness:AppShell">Layout (AppShell)</button>'
		);
}

export function previewDocument(html: string, compare: boolean, designMode = false): string {
	const designMarkup = designMode ? DESIGN_MODE_ENABLE_SCRIPT : DESIGN_ONLY_HIDE_STYLE;
	const meta = `<meta http-equiv="Content-Security-Policy" content="${PROTOTYPE_CSP}">${compare ? bridge : ''}${designMarkup}`;
	const trimmed = (designMode ? describeHubLayout(html) : html).replace(/^\uFEFF?\s*/, '');
	const match = /^<!doctype[^>]*>/i.exec(trimmed);
	if (match) return match[0] + meta + trimmed.slice(match[0].length);
	return '<!doctype html>' + meta + trimmed;
}

export type FrameMotion = { page: string } | { scroll: number };
type FrameTarget = { postMessage(message: string, origin: string, transfer: Transferable[]): void };
function valid(message: unknown): message is FrameMotion {
	if (!message || typeof message !== 'object' || Object.keys(message).length !== 1) return false;
	if ('page' in message)
		return typeof message.page === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(message.page);
	return (
		'scroll' in message &&
		typeof message.scroll === 'number' &&
		message.scroll >= 0 &&
		message.scroll <= 1
	);
}

// Opaque sandbox origins cannot be named. Send no owner data and accept events only on this frame's port.
export function connectFrame(frame: FrameTarget, receive: (motion: FrameMotion) => void) {
	const { port1, port2 } = new MessageChannel();
	port1.onmessage = ({ data }) => {
		if (valid(data)) receive(data);
	};
	frame.postMessage('hub-compare', '*', [port2]);
	return {
		dispose: () => port1.close(),
		send: (motion: FrameMotion) => {
			if (valid(motion)) port1.postMessage(motion);
		}
	};
}

// The existing players expose their current page via fragment changes or the active navigation item.
const bridge = `<script>
(()=>{
 let port,page,ignoreScroll;
 const report=()=>{if(page&&port)port.postMessage({page})};
 function change(value){
  if(!value||value===page)return;
  page=value;report();
 }
 function fragment(hash){const next=hash.slice(1).split('/')[0];if(next&&next!=='design')change(next)}
 const original=history.replaceState.bind(history);
 history.replaceState=(state,title,url)=>{
   if(typeof url==='string'&&url.startsWith('#'))fragment(url);
   else original(state,title,url);
 };
 addEventListener('hashchange',()=>fragment(location.hash));
 function observe(){
   const app=document.querySelector('#app[data-p]');
   if(app)change(app.dataset.p);
 }
 addEventListener('DOMContentLoaded',()=>{
   observe();
   new MutationObserver(observe).observe(document.body,{subtree:true,attributes:true,attributeFilter:['data-p']});
 });
 const scroller=()=>Array.from(document.querySelectorAll('main.body,.scroll,.thread,.popup,.wc'))
   .find(el=>el.clientHeight>0&&el.scrollHeight>el.clientHeight)||document.scrollingElement;
 addEventListener('scroll',event=>{
   const el=event.target===document?document.scrollingElement:event.target;
   if(!el||!port||el!==scroller())return;
   if(ignoreScroll===el.scrollTop){ignoreScroll=undefined;return}
   const range=el.scrollHeight-el.clientHeight;
   if(range>0)port.postMessage({scroll:el.scrollTop/range});
 },true);
 function apply({data}){
   if('scroll' in data){
     const el=scroller();
     if(el){el.scrollTop=data.scroll*(el.scrollHeight-el.clientHeight);ignoreScroll=el.scrollTop}
   }else if(data.page!==page){
     const next=document.querySelector('#app[data-p]')?'fp-'+data.page:data.page;
     if(location.hash!=='#'+next)location.hash=next;
     else dispatchEvent(new HashChangeEvent('hashchange'));
   }
 }
 addEventListener('message',event=>{
   if(port||event.source!==parent||event.data!=='hub-compare'||!event.ports[0])return;
   port=event.ports[0];port.onmessage=apply;report();
 });
})();
</script>`;
