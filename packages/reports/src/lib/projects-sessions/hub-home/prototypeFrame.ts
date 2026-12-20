const PROTOTYPE_CSP =
	"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data: blob:; media-src data: blob:; connect-src 'none'; frame-src 'none'; child-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
export function previewDocument(html: string, compare: boolean): string {
	const meta = `<meta http-equiv="Content-Security-Policy" content="${PROTOTYPE_CSP}">${compare ? bridge : ''}`;
	const trimmed = html.replace(/^\uFEFF?\s*/, '');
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
 function fragment(hash){change(hash.slice(1).split('/')[0])}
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
