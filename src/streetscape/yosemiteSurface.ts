import { trees } from './yosemitePlan'

// Paint on the terrain so the original headlamps, ground grain and grade
// apply. Only the three ladder crossings across Yosemite are added. Existing
// controls retain their own side-street paint. © OpenStreetMap contributors.
export function yosemiteSurface(ctx: CanvasRenderingContext2D, x: number, z: number, size: number) {
  if (x>1784 || x+size<722 || z>787 || z+size<409 || z+.28*x>989 || z+size+.28*(x+size)<900) return
  const near = (a: number,b: number,r: number) => a>x-r && a<x+size+r && b>z-r && b<z+size+r
  ctx.save()
  // North entrance to Murphy Park, mapped path 206177936. Blend into
  // the lawn before reaching the end of this roadside reconstruction.
  if (near(768,750,34)) {
    ctx.save()
    ctx.translate(767.11,737.87)
    ctx.rotate(-.277)
    const path=ctx.createLinearGradient(0,0,0,29)
    path.addColorStop(0,'#ada399')
    path.addColorStop(.65,'#948c84')
    path.addColorStop(1,'rgba(144,136,128,0)')
    ctx.fillStyle=path
    ctx.fillRect(-1.32,-.42,2.64,29)
    ctx.fillStyle='rgba(57,49,65,.38)'
    for (let j=1;j<10;j++) ctx.fillRect(-1.32,j*2.22,2.64,.052)
    ctx.restore()
  }
  for (const [a,b,angle] of [[733.96,737.35,.265],[750.87,732.61,.28],[988.72,666.36,.168]]) {
    if (!near(a,b,12)) continue
    ctx.save()
    ctx.translate(a,b)
    ctx.rotate(-angle)
    ctx.fillStyle='#474961'
    ctx.fillRect(-1.58,-6.25,3.16,12.5)
    ctx.fillStyle='#ceccca'
    for (const side of [-1,1]) ctx.fillRect(side*1.39-.09,-6.32,.18,12.64)
    for (let i=-5;i<=5;i++) ctx.fillRect(-1.32,i*1.13-.24,2.64,.48)
    ctx.restore()
  }
  // Lobed shade on the street and lawn. No new lamps or render pass.
  ctx.fillStyle='rgba(20,21,44,.18)'
  for (const [a,b,h,w] of trees) {
    if (!near(a,b,13)) continue
    for (let j=0;j<9;j++) {
      const angle=a+j*2.4, r=w*(.26+.10*Math.sin(11*j))
      ctx.beginPath()
      ctx.ellipse(a-.126*h+r*Math.cos(angle),b+.15+r*Math.sin(angle),w*.268,w*.176,angle,0,Math.PI*2)
      ctx.fill()
    }
  }
  ctx.restore()
}
