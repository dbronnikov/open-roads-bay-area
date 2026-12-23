import { key, metrics, windows } from './compare.mjs'

const safe = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const fmt = (n, places = 1) => Number.isFinite(n) ? n.toFixed(places) : '—'
const style = `
*{box-sizing:border-box}body{margin:0;background:#f6f4ef;color:#18282c;font:15px/1.48 system-ui,sans-serif}
main,header>div{max-width:1340px;margin:auto;padding:25px 4vw}header{background:#13323a;color:#fff}
header>div{padding-top:36px;padding-bottom:32px}h1{font-size:clamp(32px,4vw,54px);line-height:1.09;letter-spacing:-.045em;margin:12px 0}
h2,summary{font-size:21px;letter-spacing:-.025em;font-weight:700}h2{margin:25px 0 10px}p{max-width:85ch;margin:7px 0}
header p{color:#d9e5e1}small,.label{font:600 11px/1.5 ui-monospace,monospace;letter-spacing:.06em;text-transform:uppercase}
.label{color:#92e7ce;letter-spacing:.14em}header b{color:white}strong{font-weight:680}a{color:#065b69}code{overflow-wrap:anywhere}
.stats{display:flex;gap:24px;flex-wrap:wrap;margin-top:22px;color:#ccdfdf;font-variant-numeric:tabular-nums}.stats b{font-size:21px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,285px),1fr));gap:12px;margin:0 0 18px}
article{padding:16px 19px;background:white;border:1px solid #d8dfdc;border-top:3px solid #227568}
article small{color:#1c6b5f}article b{display:block;font-size:26px;letter-spacing:-.04em;margin:4px 0}
article p{font-size:14px;margin:0}.issues{padding:12px 18px;background:#fff4dd;border-left:3px solid #b36917}
.issues p{margin:3px 0;font-size:14px}.issues details{padding:6px 0 0;border:0}.issues summary{font-size:15px}.controls{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:18px 0 10px}
button{border:1px solid #b1c1bf;background:transparent;color:inherit;padding:7px 13px;border-radius:20px;font:inherit;cursor:pointer}
button[aria-pressed=true]{background:#183c40;color:white;border-color:#183c40}
.scroll{overflow:auto;border:1px solid #d5dfda;background:white}table{width:100%;border-collapse:separate;border-spacing:0;font-size:14px;white-space:nowrap;font-variant-numeric:tabular-nums}
th,td{text-align:right;padding:9px 10px;border-bottom:1px solid #e3e9e7}
thead th{background:#e8eeeb;font-size:13px;vertical-align:top}th:first-child{text-align:left;position:sticky;left:0;z-index:1}
th small,.sub{display:block;color:#546a6a;font-size:11px;font-weight:450;letter-spacing:0;text-transform:none}
tbody tr{background:white}tbody tr.sim{background:#f0f7f5}tbody tr:hover{background:#fff2cd}tbody th{background:inherit}
.PASS{color:#17624d}.REVIEW{color:#8b4707}.HOLD{color:#b41f2b}td:last-child{font-weight:700;font-size:11px}
.foot{color:#485e60;font-size:13px}details{border-top:1px solid #c9d5d1;padding:14px 0}summary{cursor:pointer}
li{margin:.5em 0;max-width:90ch}footer{padding:16px 0;font-size:12px;color:#4f6466;overflow-wrap:anywhere}
@media(max-width:700px){th,td{padding:8px;font-size:13px}tbody th{max-width:145px;white-space:normal}.stats{gap:10px}header>div{padding:24px 4vw}}
@media print{.controls{display:none}main,header>div{padding:8px}.scroll{overflow:visible}table,td,th,thead th,th small{font-size:9px}th,td{padding:4px}header,header p,header b,.label,.stats{background:white;color:#123}tr,article{break-inside:avoid}}
`

export function scorecard(base, candidate, status) {
  const run = candidate ?? base
  const preview = run.manifest.sim === 'preview/simV2.ts#SimV2'
  const title = preview ? 'Sim v2 preview vs. v19' : candidate ? 'Candidate vs. v19' : 'Arcade vs. Sim'
  const before = new Map(base.rows.map(r => [key(r), r]))
  const after = new Map(run.rows.map(r => [key(r), r]))
  const notices = kind => status.rows.filter(r => r.status === kind).map(n =>
    '<p><strong class="' + kind + '">' + kind + ' · ' + safe(n.key) + '</strong> &nbsp; ' +
      safe([...n.holds, ...n.reviews].join(' · ')) + '</p>').join('')
  const notes = notices('HOLD') + (status.review > 3
    ? '<details><summary>See all ' + status.review + ' review flags</summary>' + notices('REVIEW') + '</details>'
    : notices('REVIEW'))
  const rows = status.rows.map(check => {
    const a = before.get(check.key), b = after.get(check.key), row = b ?? a
    const cells = metrics.map(([, , get, precision]) => {
      const value = b && get(b), was = a && get(a)
      const delta = value - was
      const sub = !a ? 'new' : !b ? 'was ' + fmt(was, precision) : !Number.isFinite(delta) ? '—' :
        (delta === 0 ? '=' : (delta > 0 ? '+' : '−') + fmt(Math.abs(delta), precision))
      return '<td>' + fmt(value, precision) + (candidate ? '<span class="sub">' + sub + '</span>' : '') + '</td>'
    }).join('')
    return `<tr class="${row.mode}" data-result="${check.status}"><th scope="row">${safe(row.name)}
      <small>${safe(row.id)} · ${row.mode === 'arcade' ? 'Arcade' : 'Sim'}</small></th>${cells}
      <td class="${check.status}">${check.status}</td></tr>`
  }).join('')
  const get = (id, mode = 'sim') => after.get(id + '/' + mode)
  const coupe = get('z3m'), arcade = get('z3m', 'arcade'), rivian = get('r1s')
  const tight = run.rows.filter(r => r.sierra).sort((a, b) => a.sierra.minEdge - b.sierra.minEdge)[0]
  const examples = [
    coupe?.straight && arcade?.straight ? `<article><small>2002 Z3 M · braking</small>
      <b>${fmt(arcade.straight.brakeM)} → ${fmt(coupe.straight.brakeM)} m</b>
      <p>From 60 mph, the stop in Sim takes ${fmt(Math.abs(coupe.straight.brakeM - arcade.straight.brakeM))} m
      ${coupe.straight.brakeM >= arcade.straight.brakeM ? 'more' : 'less'} road than in Arcade.</p></article>` : '',
    rivian?.straight && coupe?.straight ? `<article><small>Sim · Lift off at 60 mph</small>
      <b>${fmt(rivian.straight.lift5)} vs. ${fmt(coupe.straight.lift5)} mph</b>
      <p>After five seconds with both pedals up, the R1S is at ${fmt(rivian.straight.lift5)} mph and the 2002 Z3 M is at ${fmt(coupe.straight.lift5)} mph.</p></article>` : '',
    tight ? `<article><small>Sierra · closest approach</small><b>${fmt(tight.sierra.minEdge, 2)} m</b>
      <p>${safe(tight.name)} in ${tight.mode === 'sim' ? 'Sim' : 'Arcade'}, ${fmt(tight.sierra.worstAt / 1000, 2)} km down.
      The gap is measured at the center of the car. Wheel crossings are flagged separately.</p></article>` : '',
  ]
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} · Handling scorecard</title><style>${style}</style>
<header><div><div class="label">Milpitas After Hours &nbsp; / &nbsp; Handling scorecard</div><h1>${title}</h1>
<p>${run.rows.length / 2} cars · Two modes · 120 physics steps per second · Offline</p>
${preview ? '<p>Sim rows use the unranked preview. Arcade rows use the candidate checkout’s regular engine.</p>' : ''}
<div class="stats"><span><b>${status.pass}</b> passed</span><span><b>${status.review}</b> for review</span>
<span><b>${status.hold}</b> on hold</span>${candidate ? '<span><b>' + status.changed + '</b> changed rows</span>' : ''}</div></div></header>
<main><div class="grid">${examples.join('')}</div>
${notes ? '<section class="issues">' + notes + '</section>' : ''}
<h2>How the cars respond</h2>
<p>Turn-in measures the delay before the car starts rotating at 5°/s. Turn shows the heading change after a full second of steering.
Lift is the speed left after five seconds of coasting.</p>
<p>Rail shows travel along the barrier. Rail exit measures clearance after steering away for 1.3 seconds. Edge is the smallest center-to-edge gap on Sierra Road.
Bay offset is the larger of two sideways parking errors.</p>
${candidate ? '<p><strong>Read each cell from top to bottom.</strong> The candidate measurement sits above its change from v19 in the same mode. An equals sign means exact agreement. Small changes may round to zero.</p>' : ''}
<div class="controls" aria-label="Show measurements">
${['All', 'Arcade', 'Sim', 'Review', 'Hold'].map((t, i) => '<button aria-pressed="' + (i === 0) + '">' + t + '</button>').join('')}
<span class="foot" role="status">${status.rows.length} rows</span></div>
<div class="scroll" tabindex="0" role="region" aria-label="Vehicle measurements">
<table><thead><tr><th>Vehicle <small>ID · mode</small></th>${metrics.map(([name, unit]) =>
  '<th>' + name + '<small>' + unit + '</small></th>').join('')}<th>Check</th></tr></thead><tbody>${rows}</tbody></table></div>
<p class="foot">A shorter stop helps under braking. More space after steering off the rail helps avoid a second contact. These checks do not authorize ranked times.</p>
<details><summary>How to repeat each maneuver</summary>
<ol>
<li>Launch from rest on flat pavement. Time the first tick at or above 60 mph, with zero rollout. Start a fresh car at 60 mph for full braking and another for the five-second lift.</li>
<li>At 60 mph, release the pedals. Hold full right for one second, then center for two. Repeat left. The table shows right turns. Lateral acceleration is estimated from course rotation at one second.</li>
<li>Start at 32 m/s and 5° toward a jointed rail. Hold gas and steer in for five seconds, then lift and steer away for 1.3 seconds.</li>
<li>Start at 100 mph. Adjust throttle every tick to hold speed. Compare displacement and odometer with 1,609.344 m after 36 seconds at 5, 30, 60 and 144 frames/s. The card shows signed error at 5 frames/s.</li>
<li>Let the v19 replay driver descend ${fmt(base.manifest.route.length / 1000, 2)} km from Sierra summit toward Piedmont Road, losing ${fmt(base.manifest.route.drop, 0)} m of elevation. Use the game height grid and road margins, with no scenery collisions or roadside resets. Estimate wheel centers from track and wheelbase, centered on the car.</li>
<li>Brake from 1.5 m/s on the Player Garage apron. Hold to reverse, correct a 1.15 m offset from each side, stop in the bay and wait one second. Use the game's bay walls and vehicle rectangle.</li>
</ol></details>
<details><summary>Provisional review limits</summary>
<p>Hold for a failed maneuver or changed shipped Arcade results. Review any road gap under 1 m, estimated wheel departure or new ID. ${status.artOnly ? 'Art-only mode also holds any changed Sim results or vehicle settings on existing IDs.' : 'Review vehicle setting changes. For Sim, the following changes from v19 also trigger review.'}</p>
<ul>${windows.map(([name, unit, , , limit, direction]) =>
  '<li>' + name + ' • ' + (direction === 'loss' ? 'decrease' : direction === 'gain' ? 'increase' : 'change') +
  ' over ' + limit + ' ' + unit + '</li>').join('')}</ul>
<p>See the harness README for the full checks. A review calls for a closer drive. A hold blocks the test run.</p></details>
<details><summary>Real-car context</summary>
<p>Different surfaces, tires, launch procedures and timing conventions affect road tests. These figures provide context only. They do not determine the checks.</p>
<ul>
<li><a href="https://www.caranddriver.com/reviews/a15138152/bmw-m-coupe-short-take-road-test/">Car and Driver</a> recorded 5.3 s to 60 mph for the original M Coupe and 4.8 s for the 2001 manual, a comparison for the 2002 model. <a href="https://www.motortrend.com/features/collectible-classic-1999-2002-bmw-m-coupe">MotorTrend</a> identifies the US 240 hp S52 and 315 hp S54. <a href="https://www.autoweek.com/news/a2129711/bmw-m-coupe-shes-great-dancer/">AutoWeek</a> measured 5.50 s and a 124 ft (37.8 m) stop for the original car.</li>
<li><a href="https://rivian.com/quad">Rivian</a> estimates 2.6 s for the 1,025 hp R1S Quad with Launch mode and 22-inch Super Sport wheels.</li>
<li>MotorTrend lists the <a href="https://www.motortrend.com/cars/toyota/prius/2012">2012 Prius</a> at 134 combined hp and 9.7 s to 60 mph.</li>
<li>MotorTrend measured the <a href="https://www.motortrend.com/reviews/2019-mazda-mx-5-miata-club-first-test-review">2019 MX-5 Club</a> at 5.7 s to 60 mph and 112 ft (34.1 m) to stop.
The <a href="https://www.motortrend.com/reviews/2006-chevrolet-corvette-z06-bargain-supercar-first-drive-archive">2006 Corvette Z06</a> reached 60 mph in 3.5 s and stopped in 104 ft (31.7 m).</li>
</ul></details>
<footer>Base ${base.manifest.baseSHA} · Node ${safe(run.manifest.node)}<br>
Sim source ${safe(run.manifest.sim)} · Result SHA-256 ${run.digest}<br>Offline chassis tests only. Browser input, rendering, racing and leaderboard behavior remain untested here.</footer>
</main>
<script>
const buttons = document.querySelectorAll('button')
for (const button of buttons) button.addEventListener('click', () => {
  for (const b of buttons) b.setAttribute('aria-pressed', String(b === button))
  let visible = 0
  for (const row of document.querySelectorAll('tbody tr')) {
    const filter = button.textContent
    row.hidden = !(filter === 'All' || row.className === filter.toLowerCase() || row.dataset.result === filter.toUpperCase())
    if (!row.hidden) visible++
  }
  document.querySelector('[role=status]').textContent = visible + (visible === 1 ? ' row' : ' rows')
})
</script></html>`
}
