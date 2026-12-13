import { runApp, text, paint, type AppOptions, type Frame } from 'tui'
import { makeSquare } from 'chessops/util'
import { Game, computer, promotions } from './game.ts'
const symbols={white:{king:'♔',queen:'♕',rook:'♖',bishop:'♗',knight:'♘',pawn:'♙'},black:{king:'♚',queen:'♛',rook:'♜',bishop:'♝',knight:'♞',pawn:'♟'}}
const ink='#151515',paper='#efefef',mid='#929292',dark='#303030',light='#d4d4d4'
export function options(g=new Game()):AppOptions{
 let bx=3,by=4,w=6,h=2
 let quit=()=>{}
 const square=(x:number,y:number)=>g.flip?y*8+7-x:(7-y)*8+x
 const xy=(s:number)=>g.flip?[7-s%8,Math.floor(s/8)]:[s%8,7-Math.floor(s/8)]
 function view(f:Frame){
  const {columns:c,rows:r}=f.rect
  paint(f,f.rect,{bg:paper,fg:ink})
  const line=(x:number,y:number,s:string,bold=false)=>text(f,x,y,s,{fg:ink,bg:paper,bold})
  paint(f,{x:0,y:0,columns:c,rows:1},{bg:ink,fg:paper})
  text(f,2,0,'♞  MONOCHROME  /  CHESS  1.0',{fg:paper,bg:ink,bold:true})
  line(2,2,g.status()??(g.pos.turn.toUpperCase()+' TO MOVE'+(g.pos.isCheck()?' · CHECK':'')),true)
  if(c<32||r<17){line(2,5,'Resize terminal to 32 × 17.');return}
  w=c>=76?6:c>=47?5:3;h=r>=27?2:1;bx=3;by=4
  const target=g.selected===undefined?undefined:g.pos.dests(g.selected)
  for(let y=0;y<8;y++){
   line(1,by+y*h, String(g.flip?y+1:8-y))
   for(let x=0;x<8;x++){
    const s=square(x,y),p=g.pos.board.get(s),xx=bx+x*w,yy=by+y*h
    const selected=g.selected===s, cursor=g.cursor===s, valid=target?.has(s)
    const bg=selected?mid:(x+y)%2?dark:light
    const fg=bg===dark?paper:ink
    paint(f,{x:xx,y:yy,columns:w,rows:h},{bg,fg})
    const piece=p?symbols[p.color][p.role]:valid?'·':' '
    text(f,xx+Math.floor((w-1)/2),yy+Math.floor(h/2),piece,{fg,bg,bold:true})
    if(cursor){text(f,xx,yy,'[',{fg,bg,bold:true});text(f,xx+w-1,yy+h-1,']',{fg,bg,bold:true})}
   }
  }
  for(let x=0;x<8;x++)line(bx+x*w+Math.floor(w/2),by+8*h,g.flip?'hgfedcba'[x]:'abcdefgh'[x])
  const sy=by+8*h+2
  const x=c>=76?bx+8*w+3:2,y=c>=76?4:sy
  if(c>=76){
   line(x,y,'GAME  /  '+g.mode,true);line(x,y+1,'LEVEL '+g.depth+'  ·  '+(g.battle?'BATTLE':'CLASSIC'))
   line(x,y+3,'MOVE RECORD',true)
   const log=g.history.map((m,i)=>i%2===0?String(i/2+1)+'. '+m.san+' '+(g.history[i+1]?.san??''):'').filter(Boolean)
   log.slice(-Math.max(1,r-13)).forEach((s,i)=>line(x,y+4+i,s))
  }
  const a=g.capture,elapsed=a?Date.now()-a.at:0
  if(a&&g.battle&&elapsed<1300&&c>=76){
   const phase=Math.floor(elapsed/170)%3
   line(x,r-7,'╭── BATTLE ─────────╮',true)
   line(x,r-6,'  '+symbols.white[a.attacker]+' '+['  ·  ','  ✳  ','  ×  '][phase]+symbols.black[a.defender])
   line(x,r-5,'  '+a.attacker.toUpperCase()+' WINS')
  }
  const msg=g.promotion?'PROMOTE: Q / R / B / N':g.thinking?'Computer thinking…':g.message
  line(2,Math.min(r-3,sy),msg,true)
  line(2,r-2,c>=76?'ARROWS / CLICK  SELECT    U UNDO    N NEW    M MODE    L LEVEL':'Arrows / click · U undo · N new')
  line(2,r-1,c>=76?'ENTER MOVE   F FLIP   B BATTLE   Q QUIT':'M mode · L level · F flip · B battle')
 }
 function reply(){if(g.mode!=='CPU'||g.pos.turn!=='black'||g.status()||g.thinking)return;g.thinking=true;setTimeout(()=>{if(g.mode==='CPU'&&g.pos.turn==='black'&&!g.status()){const m=computer(g.pos,g.depth);if(m)g.play(m)}g.thinking=false},g.capture&&g.battle?650:70)}
 const opts:AppOptions={view,fps:12,mouse:true,keys(key){
  const k=key.base
  if(g.promotion){const p=promotions.find(p=>p[0]===k||(p==='knight'&&k==='n'));if(p){g.play({...g.promotion,promotion:p});reply()}else if(k==='escape')g.promotion=undefined;return true}
  if(k==='q'){quit();return true}
  if(g.thinking)return true
  if(key.mouse?.action==='press'&&key.mouse.button==='left'){const x=Math.floor((key.mouse.x-bx)/w),y=Math.floor((key.mouse.y-by)/h);if(x>=0&&x<8&&y>=0&&y<8){g.choose(square(x,y));reply()}return true}
  const [x,y]=xy(g.cursor)
  if(['up','down','left','right'].includes(k)){g.cursor=square(Math.max(0,Math.min(7,x+(k==='right'?1:k==='left'?-1:0))),Math.max(0,Math.min(7,y+(k==='down'?1:k==='up'?-1:0))));return true}
  if(k==='enter'||k==='space'){g.choose(g.cursor);reply()}
  else if(k==='escape')g.selected=undefined
  else if(k==='u')g.undo()
  else if(k==='n')g.reset()
  else if(k==='m'){g.mode=g.mode==='CPU'?'2P':'CPU';reply()}
  else if(k==='l')g.depth=g.depth%3+1
  else if(k==='f')g.flip=!g.flip
  else if(k==='b')g.battle=!g.battle
  else return false
  return true
 }}
 Object.assign(opts,{bindQuit:(fn:()=>void)=>{quit=fn}})
 return opts
}
export function start(){const opts=options() as AppOptions&{bindQuit:(f:()=>void)=>void};const a=runApp(opts);opts.bindQuit(a.stop);return a}

