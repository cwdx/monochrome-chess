import { Chess } from 'chessops/chess'
import { parseFen } from 'chessops/fen'
import { parseSquare } from 'chessops/util'
import { samples, encounter, pairCount } from './examples.ts'
import { Game } from './game.ts'
import { sequence, type Sequence } from './animation.ts'
import { Scene } from './scene.ts'
import { MenuBar } from './menu.ts'
import { W, H } from './projection.ts'

// An independent, seekable proof of the actual artwork. No game session or
// computer turn is running. Reference files stay in this tab.
const canvas = document.querySelector('canvas')!
canvas.width = W
canvas.height = H
const ctx = canvas.getContext('2d')!
const image = ctx.createImageData(W, H)
const scene = new Scene()
const menu = new MenuBar()
let g = new Game()
const choose = document.querySelector('select')!
const all = document.createElement('optgroup')
all.label = 'Battle Gallery'
for (let i = 0; i < pairCount; i++) {
  const { label } = encounter(i)
  all.append(new Option(label, label.replaceAll(' ', '-')))
}
choose.append(all)
const replay = document.querySelector('button')!
const [time, flip, flat, upload] = document.querySelectorAll('input')
const reference = document.querySelector('img')!
let anim: Sequence | undefined
let raf = 0

function draw(ms: number, save = true) {
  const at = Math.min(ms, anim?.duration ?? 0)
  g.flip = flip.checked
  scene.paint(g, false, anim, at)
  menu.draw(scene, g, new Date(1993, 3, 17, 21, 28), at < (anim?.duration ?? 0))
  scene.rgba(image.data)
  ctx.putImageData(image, 0, 0)
  time.value = String(at)
  document.querySelector('output')!.value = at + ' ms'
  if (save) history.replaceState(null, '', '#' + [choose.value, at, Number(g.flip)].join('/') + (g.flat ? '/2d' : ''))
}

function load(ms?: number) {
  cancelAnimationFrame(raf)
  const index = choose.selectedIndex - samples.length - 1
  g = index < 0 ? new Game() : encounter(index).game
  g.flat = flat.checked
  anim = undefined
  const sample = samples[choose.selectedIndex - 1]
  if (sample) {
    const [board, from] = sample
    g.pos = Chess.fromSetup(parseFen(board + ' w - - 0 1').unwrap()).unwrap()
    g.play({ from: parseSquare(from), to: parseSquare('d5') })
  }
  if (g.history.length) anim = sequence(g.history[0], true, g.flat)
  time.disabled = replay.disabled = !anim
  time.max = String(anim?.duration ?? 0)
  draw(ms ?? (anim ? (g.flat ? Math.round(anim.travel / 2) : anim.travel + 365) : 0))
}

replay.onclick = () => {
  cancelAnimationFrame(raf)
  const start = performance.now()
  function frame(now: number) {
    const elapsed = Math.max(0, Math.round(now - start))
    draw(elapsed, !!anim && elapsed >= anim.duration)
    if (anim && elapsed < anim.duration) raf = requestAnimationFrame(frame)
  }
  raf = requestAnimationFrame(frame)
}
choose.onchange = () => load()
time.oninput = () => {
  cancelAnimationFrame(raf)
  draw(+time.value)
}
flat.onchange = () => load()
flip.onchange = () => draw(+time.value)
const video = document.querySelector('iframe')!
const compare = document.querySelector<HTMLButtonElement>('#compare')!
compare.onclick = () => {
  reference.hidden = true
  upload.value = ''
  video.hidden = !video.hidden
  video.src = video.hidden ? 'about:blank' : 'https://www.youtube-nocookie.com/embed/CVA_lQtIPAo'
  compare.textContent = video.hidden ? 'Compare video' : 'Close video'
}
upload.onchange = () => {
  if (!video.hidden) {
    video.hidden = true
    video.src = 'about:blank'
    compare.textContent = 'Compare video'
  }
  const file = upload.files?.[0]
  URL.revokeObjectURL(reference.src)
  reference.hidden = !file
  if (file) reference.src = URL.createObjectURL(file)
}

const [name, ms, side, view] = location.hash.slice(1).split('/')
if ([...choose.options].some((o) => o.value === name)) choose.value = name
flat.checked = view === '2d'
flip.checked = side === '1'
load(Number.isFinite(+ms) ? Math.max(0, Math.round(+ms)) : undefined)
