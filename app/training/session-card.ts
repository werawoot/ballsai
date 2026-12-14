import { tryClock } from '@/lib/training/try'

export async function drawSession(seconds: number, done: number, total: number, portrait: boolean, label: string, source: string, clock: string) {
  const canvas = document.createElement('canvas')
  canvas.width = 1080
  canvas.height = portrait ? 1920 : 1080
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas')
  await document.fonts.load('700 52px "Sarabun"', label + source)
  const middle = canvas.height / 2
  const bg = ctx.createLinearGradient(0,0,1080,canvas.height)
  bg.addColorStop(0,'#0b1220')
  bg.addColorStop(1,'#084638')
  ctx.fillStyle = bg
  ctx.fillRect(0,0,1080,canvas.height)
  ctx.strokeStyle = '#ffffff16'
  ctx.lineWidth = 6
  ctx.beginPath()
  ctx.arc(540,middle,495,0,2*Math.PI)
  ctx.stroke()
  ctx.textAlign = 'center'
  function line(text: string, offset: number, size: number, color = '#ffffff') {
    if (!ctx) return
    ctx.fillStyle = color
    ctx.font = '700 ' + size + 'px Sarabun, sans-serif'
    ctx.fillText(text,540,middle + offset,925)
  }
  line('DOENSAI.COM',-380,58,'#16e06e')
  line(tryClock(seconds),-95,212)
  line(clock,-26,38)
  line(label,90,52,'#16e06e')
  line(done + ' / ' + total,235,125)
  ctx.fillStyle='#ffffff33'
  ctx.fillRect(140,middle+285,800,16)
  ctx.fillStyle='#16e06e'
  ctx.fillRect(140,middle+285,total > 0 ? 800 * Math.min(done, total) / total : 0,16)
  line(source,402,40)
  return canvas.toDataURL('image/png')
}
