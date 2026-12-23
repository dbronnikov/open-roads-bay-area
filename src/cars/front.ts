import * as T from 'three'
import type { Face } from './face'
import { patch, steps } from './surface'

type Finish = string | CanvasGradient
type Outline = string | Path2D

// A half-width decal wraps the bumper on both sides of the centre line. Draw
// the fine grille mesh, reflectors and optics into one mipmapped texture so
// even dozens of small lights read cleanly on a phone. Drawings use mm above
// the road for y and thousandths of half-width for x.
export function addFront(f: Face) {
  if (f.spec.id === 'r1s' || f.spec.id === 'etron') return
  if (f.spec.id === 'tundra') return
  if (f.spec.id === 'z06' || f.spec.id === 'evo9' || f.spec.id === 'crown') return // Integrated grille and lamps.
  const { spec, W, bottom } = f
  const { id } = spec
  const top = Math.max(...f.xs.map(f.rim))
  const white = new T.MeshBasicMaterial({ color: '#f7fdff' })
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = Math.ceil((canvas.width * (top - bottom)) / W)
  const g = canvas.getContext('2d')!
  g.setTransform(
    canvas.width / 1000,
    0,
    0,
    -canvas.height / (1000 * (top - bottom)),
    0,
    (canvas.height * top) / (top - bottom),
  )
  g.lineCap = g.lineJoin = 'round'
  const black = '#080912'
  const pearl = '#e2f6ff'
  const gold = '#ff952e'

  function gradient(low: number, high: number, ...colors: string[]) {
    const ramp = g.createLinearGradient(0, low, 0, high)
    colors.forEach((color, i) => ramp.addColorStop(i / (colors.length - 1), color))
    return ramp
  }
  const metal = (a: number, b: number) =>
    gradient(a, b, '#98879b', '#514f64', '#191c27', '#fff4e9', '#a6c1e2', '#646379')
  function draw(d: Outline, fill: Finish | null, stroke?: Finish, size = 3) {
    const path = typeof d === 'string' ? new Path2D(d) : d
    if (fill) {
      g.fillStyle = fill
      g.fill(path)
    }
    if (stroke) {
      g.lineWidth = size
      g.strokeStyle = stroke
      g.stroke(path)
    }
  }
  function line(d: Outline, color: Finish, size = 3) {
    draw(d, null, color, size)
  }
  function clip(d: Outline, inside: () => void) {
    g.save()
    g.clip(typeof d === 'string' ? new Path2D(d) : d)
    inside()
    g.restore()
  }
  function ellipse(x: number, y: number, rx: number, ry: number) {
    const path = new Path2D()
    path.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
    return path
  }
  function pill(x: number, y: number, width: number, height: number, r: number) {
    const path = new Path2D()
    path.roundRect(x - width / 2, y - height / 2, width, height, r)
    return path
  }
  function led(d: Outline, width: number, color = pearl) {
    line(d, '#81b9f353', width * 1.8)
    line(d, color, width)
    line(d, '#ffffff', width * 0.52)
  }
  function bezel(d: Outline, low: number, high: number, optics: () => void) {
    draw(d, gradient(low, high, '#646887', '#322f47', '#10121e', '#242d40', '#59617c'), black, 9)
    clip(d, () => {
      optics()
      // Bright upper edge and the reflection of a strip of sky on the lens.
      draw(d, gradient(low, high, '#7880bb44', '#0f162000', '#15162500', '#cda6b245'))
      draw(`M250 ${high - 26} L967 ${high + 30} V${high - 26} L250 ${high - 33}Z`, '#effaff2a')
    })
    line(d, gradient(low, high, '#888198', '#161524', '#181a29'), 4)
  }
  function projector(x: number, y: number, r: number, on = true, ring?: string) {
    const rx = r / W
    draw(ellipse(x, y, rx, r), metal(y - r, y + r), black, 5)
    const lens = g.createRadialGradient(x, y + r * 0.16, r * 0.08, x, y, r * 0.75)
    const shades = on
      ? ['#ffffff', '#ffffff', '#e6f9ff', '#7c9dc5', '#19283f']
      : ['#adb8e0', '#414860', '#18202e', '#141624', '#767f9a']
    shades.forEach((v, i) => lens.addColorStop(i / 4, v))
    draw(ellipse(x, y, rx * 0.77, r * 0.77), lens, black, 4)
    if (ring) led(ellipse(x, y, rx * 0.88, r * 0.88), r * 0.173, ring)
    draw(ellipse(x - r * 0.18, y + r * 0.38, r * 0.32, r * 0.12), '#ffffffba')
    // The rim of the projector casing reflects the sky, independently of
    // the beam. Keep the brightest part raised just above the lens texture.
    const arc = steps(11, 0.92 * Math.PI, 1.92 * Math.PI)
    rib(
      arc.map((t) => [x + Math.cos(t) * rx * 0.69, y + Math.sin(t) * r * 0.69]),
      3,
    )
    if (on) {
      const glow = g.createRadialGradient(x, y, r * 0.42, x, y, r * 1.8)
      glow.addColorStop(0, '#b7ddff99')
      glow.addColorStop(0.48, '#8acaee35')
      glow.addColorStop(1, '#92b6ef00')
      draw(ellipse(x, y, rx * 1.84, r * 1.8), glow)
      draw(ellipse(x, y, rx * 1.65, r * 0.055), '#e4faff70')
      const lamp = steps(15, 0, Math.PI * 2).slice(0, -1)
      for (const side of [-1, 1]) {
        f.poly(
          lamp.map((t) => [
            (side * (x + rx * 0.38 * Math.cos(t))) / 1000,
            (y + r * 0.38 * Math.sin(t)) / 1000,
          ]),
          white,
          0.009,
        )
      }
    }
  }
  function duct(d: Outline, low: number, high: number, weave: 'mesh' | 'slats' | 'plain' = 'mesh') {
    draw(d, gradient(low, high, '#191824', '#0d0e19', '#04040a'), black, 8)
    clip(d, () => {
      if (weave === 'mesh') {
        const mesh = new Path2D()
        for (let x = -300; x < 1300; x += 26)
          for (const slope of [-1, 1]) {
            mesh.moveTo(x, low)
            mesh.lineTo(x + (high - low) * slope * 1.2, high)
          }
        line(mesh, '#34313c', 3)
      } else if (weave === 'slats') {
        for (let y = low + 31; y < high; y += 33)
          draw(`M-2 ${y} h980 v-14 h-980Z`, gradient(y - 14, y, '#171621', '#0b0d13', '#5a5970'))
      }
      line(d, '#08061297', 31)
      line(d, gradient(low, high, '#83798b', '#242331', '#090911'), 12)
    })
  }
  // Polished trim and the splitter stand proud of the lens/duct surfaces.
  function rib(points: number[][], radius: number, mat = f.chrome) {
    for (const s of [-1, 1])
      f.line(
        points.map(([x, y]) => [(s * x) / 1000, y / 1000]),
        radius / 1000,
        mat,
        0.008,
      )
  }
  function toyota(y: number, size: number, hybrid = false) {
    const rx = size / W
    const silver = metal(y - size * 0.72, y + size * 0.72)
    draw(ellipse(0, y, rx, size * 0.68), hybrid ? '#1262bc' : black, black, 11)
    draw(ellipse(0, y, rx * 0.85, size * 0.56), black)
    line(ellipse(0, y, rx, size * 0.68), silver, size * 0.105)
    line(ellipse(0, y + size * 0.28, rx * 0.73, size * 0.32), silver, size * 0.105)
    line(ellipse(0, y - size * 0.04, rx * 0.28, size * 0.57), silver, size * 0.12)
  }
  if (id === 's2000') {
    // Swept AP2 housing with three under-glass elements. Only the
    // low beam has an emissive core. The outboard indicator stays amber.
    bezel(
      'M341 497 C407 554 600 622 762 647 Q880 673 958 675 L928 602 Q889 532 786 504 C698 478 632 458 549 470 L363 485Z',
      458, 677, () => {
        draw('M345 494 Q569 592 909 659 L850 535 L621 471Z', metal(463,655))
        draw('M379 498 L667 546 L897 640 L792 506 L574 474Z', '#22202e')
        projector(499,526,47,false)
        projector(669,550,66)
        projector(831,584,48,false)
        draw('M875 563 L940 661 L901 646 L852 573Z',gradient(560,651,'#b54713',gold,'#ffe6a1'))
        for(let i=0;i<5;i++) line('M'+(865+7*i)+' '+(577+i*12)+' l20 8','#ffc975',3)
        line('M373 495 L555 479 Q620 467 741 502 L832 537',metal(473,546),6)
      },
    )
    draw('M-4 504 Q51 505 55 525 L59 561 Q61 580 45 581 H-4', '#202030', metal(506, 580), 6)
    draw('M-3 541 L23 541 L33 578 H44 L36 511 H28 L22 531 H-3Z', pearl)
    duct('M-60 395 L493 388 Q551 386 528 342 L455 228 Q437 209 381 208 H-60Z', 208, 395, 'plain')
    for(const [i,span] of [434,458,477,496,517].entries()){
      const y=233+i*32
      draw('M-2 '+y+' h'+span+' v9 H-2Z',gradient(y,y+9,'#11101b','#534e56','#1d1f2e'))
    }
    rib([[0,390],[346,388],[487,385],[514,373]],5,f.black)
    duct(
      'M613 247 Q636 288 668 354 L826 378 Q847 370 836 337 L806 262 Q796 235 765 235 L626 232Z',
      245,
      355,
      'plain',
    )
    draw('M632 252 L661 295 L816 325 L778 269Z', gradient(257, 314, '#090912', '#3a3a46', '#060611'))
    line('M628 249 L657 303 L825 341', '#43404d', 5)
    rib(
      [
        [0, 217],
        [352, 217],
        [420, 222],
      ],
      5,
      f.black,
    )
    rib(
      [
        [0, 162],
        [405, 162],
        [540, 172],
        [830, 174],
        [915, 193],
      ],
      9,
      f.black,
    )
  } else if (id === 'frs') {
    bezel(
      'M368 519 L529 581 Q635 631 803 662 L954 668 Q923 618 836 553 C792 497 742 475 663 493 L542 515 L443 487 Z',
      490,
      678,
      () => {
        draw('M385 528 L830 667 L759 533 L540 519Z', metal(511, 641))
        projector(536, 540, 40, false)
        projector(684, 569, 63)
        line('M449 512 L564 525 L684 505 Q759 494 818 575',metal(494,578),13)
        draw('M830 575 L898 653 L932 656 L849 574Z',metal(562,653))
        line('M810 553 L871 636', gold, 14)
      },
    )
    duct('M-60 449 L359 447 Q392 447 422 410 L581 214 Q596 189 559 187 H-60Z', 187, 449)
    rib(
      [
        [0, 387],
        [395, 387],
      ],
      7,
      f.black,
    )
    duct('M590 401 L855 434 L828 253 L718 238Z', 237, 431, 'plain')
    draw('M616 380 L828 410 L819 363 L655 340Z', metal(339, 404))
    line('M664 362 L785 382', gold, 13)
    for(const [x,y,w] of [[701,321,115],[715,298,94],[726,274,75]])
      draw('M'+x+' '+y+' l'+w+' 15 v-9 l-'+w+' -15Z',gradient(y-10,y+15,'#05070c','#474853'))
    draw(ellipse(0, 539, 79, 43), black, metal(496, 582), 7)
    draw('M-4 550 L77 542 L64 532 H-4Z', pearl)
    f.poly(
      [
        [0.041, 0.575],
        [0.007, 0.55],
        [-0.013, 0.55],
      ],
      white,
      0.008,
    )
    f.poly(
      [
        [-0.041, 0.504],
        [-0.007, 0.532],
        [0.013, 0.532],
      ],
      white,
      0.008,
    )
    rib(
      [
        [0, 152],
        [560, 151],
        [652, 168],
        [855, 186],
        [941, 208],
      ],
      11,
      f.black,
    )
  } else if (id === 'miata') {
    bezel(
      'M341 487 Q506 524 613 573 C696 629 773 595 954 634 Q924 593 797 546 C735 505 752 463 674 467 L539 505Z',
      470,
      633,
      () => {
        line('M436 502 L621 533 L765 596 L923 629', metal(496, 603), 29)
        draw('M759 529 L832 596 L935 628 L858 580Z',metal(531,617))
        projector(684,537,55)
        led('M402 499 L595 519 Q626 526 633 503 Q682 455 735 514 L804 569', 7)
        line('M786 558 L853 605', gold, 10)
      },
    )
    duct('M-60 409 Q298 421 519 385 Q571 378 545 335 L411 206 Q367 181 308 182 L-60 179Z', 180, 411, 'slats')
    line('M-3 338 L497 341', '#3a3d50', 18)
    rib(
      [
        [0, 346],
        [487, 349],
      ],
      4,
    )
    duct('M628 277 L839 342 L791 236 L595 207Z', 211, 341, 'plain')
    for(let i=0;i<6;i++) led('M'+(631+i*27)+' '+(248+i*9)+' l20 7',13)
    draw(ellipse(0, 504, 70, 49), black, metal(455, 553), 7)
    line('M-3 492 Q19 520 64 524', pearl, 9)
    rib(
      [
        [0, 151],
        [382, 151],
        [592, 168],
        [864, 198],
      ],
      8,
      f.black,
    )
  } else if (spec.make === 'BMW') {
    // Headlights, outline of the kidney grille and lower valance are
    // generation-specific. Older cars have separate high-beam reflectors.
    const z3 = id === 'z3m',
      e46 = id === 'e46',
      cab = id === '135i'
    const kidney = z3
      ? 'M21 569 Q14 590 44 594 L259 603 Q303 605 288 572 L259 498 Q247 469 206 472 L79 475 Q47 477 40 497Z'
      : e46
        ? 'M22 596 Q13 636 56 639 L260 648 Q316 649 311 612 L298 524 Q296 498 255 498 H92 Q54 501 46 527Z'
        : cab
          ? 'M22 630 Q20 671 65 675 L278 685 Q336 685 324 634 L301 546 Q295 513 242 513 H126 Q75 513 59 546Z'
          : 'M19 613 Q13 649 57 653 L311 664 Q371 663 340 608 L297 527 Q285 505 238 505 H121 Q66 508 49 543Z'
    const [lo, hi] = z3 ? [469, 603] : e46 ? [498, 648] : cab ? [513, 685] : [505, 664]
    const trim = metal(lo, hi)
    draw(kidney, black, black, 26)
    clip(kidney, () => {
      for (let x = 56; x < 347; x += z3 ? 30 : 27) {
        const slat = g.createLinearGradient(x - 6, 0, x + 7, 0)
        slat.addColorStop(0, '#13101d')
        slat.addColorStop(0.55, e46 || z3 ? '#c8bfbe' : '#787489')
        slat.addColorStop(0.63, '#383748')
        slat.addColorStop(1, '#151621')
        line(`M${x} ${lo}V${hi}`, slat, 13)
      }
      line(kidney, '#090818a6', 37)
    })
    line(kidney, trim, 17)
    line(kidney, '#dfe6f590', 5)
    // The roundel is asymmetric. Its white quadrants sit
    // over the mirrored blue field, conforming to the curve of the nose.
    const badge = z3 ? 636 : hi + 41,
      r = z3 ? 30 : 38
    draw(ellipse(0, badge, r / W, r), black, metal(badge - r, badge + r), 4)
    draw(ellipse(0, badge, (0.66 * r) / W, 0.66 * r), '#3299f0', pearl, 2)
    for (const side of [-1, 1]) {
      const corner = steps(6, 0, Math.PI / 2).map((t) => [
        (side * 0.00066 * r * Math.cos(t)) / W,
        (badge + side * 0.66 * r * Math.sin(t)) / 1000,
      ])
      f.poly([[0, badge / 1000], ...corner], white, 0.007)
    }
    rib(
      [
        [53, hi - 9],
        [z3 ? 255 : e46 ? 260 : cab ? 278 : 311, hi],
      ],
      5,
    )
    if (z3) {
      bezel(
        'M312 474 Q378 613 475 618 L906 637 L829 495 Q816 470 756 467Z',
        469,
        651,
        () => {
          projector(459, 554, 69, false)
          projector(652, 562, 71)
          draw('M351 487 L824 509 L789 537 L691 503 L428 498Z', metal(473, 522))
          line('M774 514 L818 538 L850 603', pearl, 11)
        },
      )
      duct('M-60 337 H476 L441 204 H-60Z', 204, 337)
      duct('M472 338 L818 343 Q850 242 743 224 L439 204Z', 203, 343, 'plain')
      draw('M480 335 L547 336 L510 215 L443 205Z', metal(209, 334))
      line('M865 376 L965 384', gold, 26)
    } else if (e46) {
      bezel(
        'M339 639 L874 679 Q914 660 897 581 L879 508 L711 503 Q630 459 534 496 Q427 469 347 511Z',
        478,
        678,
        () => {
          projector(452, 567, 75, false, '#fff3ce')
          projector(646, 574, 76, true, '#fff3ce')
          draw('M768 513 L808 662 L900 670 L885 515Z', metal(501, 668))
          line('M784 526 L804 588 L889 591', gold, 14)
          line('M340 626 L893 662', '#15111c', 14)
        },
      )
      line('M-5 456 L932 477', '#2c2330', 4)
      duct('M-60 357 L509 352 Q539 351 520 322 L447 203 H-60Z', 202, 354)
      rib(
        [
          [0, 291],
          [474, 291],
        ],
        4,
      )
      duct('M609 321 Q633 354 714 345 L867 323 L793 226 L640 229 Q580 254 609 321Z', 225, 353, 'plain')
      projector(712, 287, 52, false)
      line('M879 395 H943', gold, 21)
    } else if (cab) {
      bezel(
        'M357 599 Q366 659 455 688 Q616 737 869 712 L859 596 Q854 555 784 545 L658 512 Q594 494 508 520 L389 532 Q348 543 357 599Z',
        507,
        724,
        () => {
          projector(471, 596, 72, false, '#ffde8a')
          projector(657, 607, 84, true, '#ffde8a')
          draw('M762 558 L795 706 L875 706 L843 588Z', metal(555, 715))
          line('M786 572 L841 605 L842 669', gold, 17)
          line('M405 661 Q684 729 863 697', pearl, 10)
        },
      )
      duct('M-60 368 H414 L495 221 Q502 202 453 202 H-60Z', 202, 368)
      duct('M531 361 L849 409 L818 353 L769 244 L595 236Z', 236, 408)
      rib(
        [
          [578, 293],
          [825, 328],
        ],
        11,
      )
    } else {
      bezel(
        'M369 528 Q395 581 465 646 Q688 678 946 692 Q902 539 766 522 Q579 511 369 528Z',
        501,
        714,
        () => {
          projector(511, 590, 57, false, '#ffedb5')
          projector(663, 596, 67, true, '#ffedb5')
          draw('M736 535 L803 681 L948 693 Q885 532 736 535Z', metal(545, 695))
          line('M871 579 L908 621 L927 672', gold, 16)
          line('M449 633 Q641 663 936 682', '#6c7489', 10)
        },
      )
      duct('M-60 379 H341 Q383 378 394 350 L453 228 Q458 190 374 189 H-60Z', 194, 374)
      duct('M476 379 L771 363 Q859 351 887 220 L601 218 Q571 308 476 379Z', 214, 390, 'plain')
      line('M585 225 L854 228', '#595468', 5)
      line('M912 451 L964 465', gold, 23)
    }
    rib(
      [
        [0, bottom * 1000 + 18],
        [446, bottom * 1000 + 21],
        [621, 157],
        [820, 182],
        [922, 201],
      ],
      8,
      f.black,
    )
  } else if (id === 'prius') {
    // 2012 liftback, halogen projector and the clear vertical DRL stack.
    bezel('M420 577 Q538 727 723 795 L783 752 L972 791 L972 648 Q808 593 674 587Z',
      574, 800, () => {
        draw('M459 591 L676 603 L936 664 L957 779 L773 736 L714 773Z', metal(592, 768))
        projector(594, 659, 52, false)
        projector(779, 685, 62)
        draw('M891 665 L969 668 L969 752 L901 721Z', gold, '#48291d', 4)
        for (const y of [675, 687, 699]) line(`M901 ${y} l68 12`, '#ffd28c', 4)
        line('M464 588 L661 595 L869 624', '#e8f4fe', 6)
      })
    duct('M83 632 L375 624 L341 579 L102 581Z', 580, 630, 'plain')
    line('M104 602 L350 602', '#423947', 4)
    toyota(609, 75, true)
    duct('M-60 435 H448 Q487 435 513 399 L667 246 Q677 225 629 225 H-60Z', 210, 435, 'slats')
    draw('M-4 434 H459 Q482 432 499 410 L531 367 H-4Z', gradient(367,434,'#211e27','#433f49'))
    bezel('M748 483 L871 494 L839 299 Q828 277 779 282 L756 357Z', 280, 492, () => {
      draw('M762 473 L859 484 L830 310 L790 303Z', metal(301, 478))
      for (const x of [777,791,803,815,827,839]) line(`M${x} 467 l-4 -60`, '#e4e1d5', 4)
      line('M770 396 L844 403', '#2c2a35', 6)
      for (const y of [324,346,368]) led(`M787 ${y} l37 3`, 13)
    })
    rib([[0,197],[507,197],[643,201],[759,216],[923,238]],5,f.black)
  }

  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const material = new T.MeshBasicMaterial({ map, alphaTest: 0.23, alphaToCoverage: true })
  const uv: number[] = []
  const grid = [
    ...f.xs
      .slice(1)
      .reverse()
      .map((x) => -x),
    ...f.xs,
  ]
  const overlay = patch(f.body, material, grid, f.ys, (x, t) => {
    const p = f.edge(x, t)
    p.z -= 0.004
    uv.push(Math.abs(x), (p.y - bottom) / (top - bottom))
    return p
  })
  overlay.geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
}
