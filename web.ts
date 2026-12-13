import { WTerm } from '@wterm/dom'
import { GhosttyCore } from '@wterm/ghostty'
import '@wterm/dom/css'
const host=document.querySelector<HTMLElement>('#terminal')!
const status=document.querySelector<HTMLElement>('#status')!
let worker:Worker|undefined,term:WTerm|undefined
function send(data:string){worker?.postMessage({type:'data',data})}
async function start(){
 worker?.terminate();term?.destroy();host.replaceChildren();status.textContent='BOOTING GHOSTTY…'
 try{
 const core=await GhosttyCore.load()
 term=new WTerm(host,{core,rows:30,autoResize:true,renderer:'dom',scrollbackLines:0,cursorBlink:false,onData:send,onResize:(cols,rows)=>worker?.postMessage({type:'resize',cols,rows})})
 await term.init()
 worker=new Worker(new URL('./worker.ts',import.meta.url),{type:'module'})
 worker.onmessage=e=>{if(e.data.type==='write')term?.write(e.data.data);if(e.data.type==='exit')status.textContent='SESSION ENDED / RESTART TO PLAY'}
 worker.onerror=e=>{status.textContent=e.message}
 worker.postMessage({type:'start',cols:term.cols,rows:term.rows})
 status.textContent='GHOSTTY / LOCAL SESSION';term.focus()
 }catch(e){status.textContent=String(e)}
}
document.querySelector('#restart')!.addEventListener('click',()=>void start())
document.querySelectorAll<HTMLButtonElement>('[data-key]').forEach(b=>b.addEventListener('click',()=>{send(b.dataset.key!);term?.focus()}))
void start()

