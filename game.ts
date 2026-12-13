import { Chess, normalizeMove } from 'chessops/chess'
import { makeFen } from 'chessops/fen'
import { makeSan } from 'chessops/san'
import type { NormalMove, Role, Square } from 'chessops/types'
export const promotions = ['queen','rook','bishop','knight'] as const
const values:Record<Role,number>={pawn:100,knight:320,bishop:330,rook:500,queen:900,king:0}
export function moves(p:Chess):NormalMove[]{
 const out:NormalMove[]=[]
 for(const [from,dests] of p.allDests()) for(const to of dests){
  if(p.board.get(from)?.role==='pawn' && (to<8||to>=56)) for(const promotion of promotions) out.push({from,to,promotion})
  else out.push({from,to})
 }
 return out
}
function evaluate(p:Chess):number{
 const o=p.outcome();if(o)return o.winner?(o.winner==='white'?100000:-100000):0
 let v=0
 for(const [s,piece] of p.board){const center=7-Math.abs(s%8-3.5)-Math.abs(Math.floor(s/8)-3.5);v+=(piece.color==='white'?1:-1)*(values[piece.role]+(piece.role==='king'?0:center*4))}
 return v
}
function search(p:Chess,d:number,a:number,b:number):number{
 if(!d||p.isEnd())return evaluate(p)
 const white=p.turn==='white';let best=white?-Infinity:Infinity
 for(const m of moves(p)){
  const q=p.clone();q.play(m);const v=search(q,d-1,a,b)
  if(white){best=Math.max(best,v);a=Math.max(a,best)}else{best=Math.min(best,v);b=Math.min(b,best)}
  if(a>=b)break
 }
 return best
}
export function computer(p:Chess,depth:number){
 let best:NormalMove|undefined,score=p.turn==='white'?-Infinity:Infinity
 for(const m of moves(p)){const q=p.clone();q.play(m);const n=search(q,depth-1,-Infinity,Infinity);if(!best||(p.turn==='white'?n>score:n<score)){best=m;score=n}}
 return best
}
export class Game {
 pos=Chess.default()
 history:{pos:Chess,san:string}[]=[]
 cursor:Square=12
 selected:Square|undefined
 promotion:NormalMove|undefined
 mode:'CPU'|'2P'='CPU'
 depth=2
 flip=false
 battle=true
 last:NormalMove|undefined
 capture:{attacker:Role,defender:Role,at:number}|undefined
 message='Choose a piece.'
 thinking=false
 positionKey(p:Chess){return makeFen(p.toSetup(),{epd:true})}
 repetition(){const k=this.positionKey(this.pos);return 1+this.history.filter(h=>this.positionKey(h.pos)===k).length}
 status(){const o=this.pos.outcome();if(o)return o.winner?o.winner.toUpperCase()+' WINS':'DRAW';if(this.repetition()>=3)return 'DRAW · REPETITION';if(this.pos.halfmoves>=100)return 'DRAW · 50 MOVES';return undefined}
 play(m:NormalMove){
  if(this.status())return false
  const n=normalizeMove(this.pos,m) as NormalMove
  if(!this.pos.isLegal(n)){this.message='Illegal move.';return false}
  const a=this.pos.board.get(n.from)!, b=this.pos.board.get(n.to)
  const capture=b?.color!==a.color?b?.role:undefined
  const ep=a.role==='pawn' && n.to===this.pos.epSquare && !b && n.from%8!==n.to%8
  const san=makeSan(this.pos,n)
  this.history.push({pos:this.pos.clone(),san});this.pos.play(n)
  this.last=n;this.selected=undefined;this.promotion=undefined
  this.capture=capture||ep?{attacker:a.role,defender:capture??'pawn',at:Date.now()}:undefined
  this.message=this.capture?a.role+' takes '+this.capture.defender+'.':san
  return true
 }
 choose(s:Square){
  this.cursor=s;if(this.status()||this.thinking||this.promotion)return
  if(this.selected!==undefined){
   const m=normalizeMove(this.pos,{from:this.selected,to:s,promotion:'queen'}) as NormalMove
   const base={from:m.from,to:m.to}
   if(this.pos.board.get(m.from)?.role==='pawn'&&(s<8||s>=56)&&this.pos.isLegal(m)){this.promotion=base;return}
   if(this.pos.isLegal(base)){this.play(base);return}
  }
  if(this.pos.board.get(s)?.color===this.pos.turn)this.selected=this.selected===s?undefined:s
  else this.message='Choose a legal destination.'
 }
 undo(){const count=this.mode==='CPU'&&this.pos.turn==='white'?2:1;for(let i=0;i<count;i++){const h=this.history.pop();if(h)this.pos=h.pos}this.selected=undefined;this.promotion=undefined;this.last=undefined;this.capture=undefined;this.message='Move undone.'}
 reset(){this.pos=Chess.default();this.history=[];this.cursor=12;this.selected=undefined;this.promotion=undefined;this.last=undefined;this.capture=undefined;this.message='New game.'}
}

