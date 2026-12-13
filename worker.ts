const inputs=new Set<(data:Uint8Array)=>void>(),resizes=new Set<()=>void>()
let cols=80,rows=30
const encoder=new TextEncoder(),decoder=new TextDecoder()
const send=(data:string|Uint8Array)=>{self.postMessage({type:'write',data:typeof data==='string'?data:decoder.decode(data)});return true}
const stdout={isTTY:true,get columns(){return cols},get rows(){return rows},write:send,on(event:string,fn:()=>void){if(event==='resize')resizes.add(fn);return stdout},off(event:string,fn:()=>void){resizes.delete(fn);return stdout}}
const stdin={isTTY:true,setRawMode(){return stdin},resume(){return stdin},pause(){return stdin},on(event:string,fn:(data:Uint8Array)=>void){if(event==='data')inputs.add(fn);return stdin},off(event:string,fn:(data:Uint8Array)=>void){inputs.delete(fn);return stdin}}
Object.assign(globalThis,{process:{stdout,stdin,stderr:{isTTY:false,write:send},env:{TERM:'xterm-256color',COLORTERM:'truecolor'},argv:['node','chess'],pid:1,platform:'browser',on(){},off(){},exit(code=0){self.postMessage({type:'exit',code});self.close()}},setImmediate:(fn:()=>void)=>setTimeout(fn,0),clearImmediate:clearTimeout})
self.addEventListener('message',async(e:MessageEvent)=>{
 const m=e.data
 if(m.type==='start'){cols=m.cols;rows=m.rows;try{const {start}=await import('./app.ts');const app=start();await app.done();self.postMessage({type:'exit'})}catch(error){send(String(error));self.postMessage({type:'exit'})}}
 else if(m.type==='data')for(const fn of inputs)fn(encoder.encode(m.data))
 else if(m.type==='resize'){cols=m.cols;rows=m.rows;for(const fn of resizes)fn()}
})

