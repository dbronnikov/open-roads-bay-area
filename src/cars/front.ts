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
    // AP2. A dipping lower edge to each projector pod, with the turn signal
    // under a separate triangular reflector at the wing.
    bezel(
      'M364 499 Q343 511 377 533 C455 594 680 653 914 660 Q870 539 799 515 C687 481 640 453 575 465Z',
      459,
      666,
      () => {
        draw('M350 513 Q498 550 696 545 L831 654 Q496 602 350 513', metal(482, 641))
        projector(507, 530, 48, false)
        projector(653, 548, 65)
        draw('M737 532 L768 623 L879 647 L821 566Z', metal(524, 633))
        line('M775 561 L848 615', gold, 16)
        led('M405 516 L565 483 Q627 471 712 508', 8, '#fff2ce')
      },
    )
    draw('M-4 504 Q51 505 55 525 L59 561 Q61 580 45 581 H-4', '#202030', metal(506, 580), 6)
    draw('M-3 541 L23 541 L33 578 H44 L36 511 H28 L22 531 H-3Z', pearl)
    duct('M-60 378 L477 372 Q520 372 503 334 L435 228 Q421 208 379 208 H-60Z', 208, 378, 'slats')
    line('M-2 349 L459 344', '#555563', 5)
    duct(
      'M604 262 Q623 311 681 344 L788 354 Q826 355 820 327 L805 269 Q802 246 771 248 L624 245Z',
      245,
      355,
      'plain',
    )
    draw('M623 265 L660 293 L793 314 Q760 259 623 265Z', gradient(257, 314, '#090912', '#3a3a46', '#060611'))
    line('M618 262 L654 303 L792 327', '#43404d', 5)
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
      'M382 519 L471 557 Q600 614 801 668 L926 679 L836 553 Q789 488 710 495 L560 508 L447 494Z',
      490,
      678,
      () => {
        draw('M385 528 L830 667 L759 533 L540 519Z', metal(511, 641))
        projector(536, 540, 40, false)
        projector(684, 569, 63)
        led('M449 512 L585 525 L682 512 Q759 508 815 598', 10)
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
    projector(750, 294, 41, false)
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
      'M382 492 Q564 531 636 587 Q671 608 727 609 L913 634 L760 534 Q728 462 661 476 L580 503Z',
      470,
      633,
      () => {
        line('M436 502 L621 533 L765 596 L923 629', metal(496, 603), 29)
        projector(686, 543, 58)
        led('M507 515 L610 531 Q642 467 732 516 L818 584', 9)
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
    led('M647 251 L792 297', 16)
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
        'M323 519 C341 590 412 632 530 638 L888 648 Q904 596 839 517 Q813 482 735 476 L420 469 Q307 468 323 519Z',
        469,
        651,
        () => {
          projector(459, 554, 69, false)
          projector(652, 562, 71)
          draw('M351 487 L824 509 L789 537 L691 503 L428 498Z', metal(473, 522))
          line('M774 514 L818 538 L850 603', gold, 14)
        },
      )
      duct('M-60 356 L413 356 Q495 356 474 304 L441 223 Q424 189 375 189 H-60Z', 188, 356)
      duct('M558 343 L818 349 L770 260 L549 252Z', 252, 350, 'plain')
      line('M569 291 L763 298', '#535265', 7)
      line('M852 366 L927 374', gold, 15)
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
        'M362 603 Q417 626 504 642 Q800 716 927 712 L896 623 Q870 527 802 522 L537 505 Q446 497 411 535Z',
        501,
        714,
        () => {
          projector(492, 568, 61, false, '#ffedb5')
          projector(653, 591, 76, true, '#ffedb5')
          draw('M754 552 L803 685 L928 704 L850 579Z', metal(545, 695))
          line('M772 561 L843 595 L874 660', gold, 16)
          line('M398 605 Q641 664 914 694', '#6c7489', 10)
        },
      )
      duct('M-60 375 H482 Q501 375 488 354 L381 209 Q369 194 340 194 H-60Z', 194, 374)
      duct('M575 373 L839 392 Q885 395 861 353 L781 242 Q737 201 593 217 L521 227Z', 214, 390)
      line('M547 236 L739 248 L830 367', '#595468', 5)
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
  } else if (id === 'r1s') {
    // Stadium light surrounds, central segmented lightbar, camera and tow eyes.
    draw('M-4 954 H952 V1072 H-4Z', gradient(954, 1072, '#5b6379', '#e7feff', '#d2f5ff', '#4c5366'), black, 5)
    draw('M-5 983 H947 V1047 H-5Z', gradient(983, 1047, '#bff0ff', '#ffffff', '#f4fcff', '#d8f4ff'))
    line('M869 1017 H953', gold, 27)
    for (let i = 16; i < 565; i += 29) line(`M${i} 992v43`, '#87add72a', 4)
    const oval = pill(681, 971, 189, 387, 95)
    draw(oval, gradient(778, 1167, '#353549', '#0e101a', '#2b3345'), black, 8)
    led(pill(681, 971, 142, 337, 73), 31)
    for (const y of [920, 1018]) {
      draw(pill(681, y, 98, 71, 29), metal(y - 34, y + 34), black, 5)
      led(`M653 ${y}h56`, 32)
      rib(
        [
          [654, y],
          [708, y],
        ],
        10,
        white,
      )
    }
    draw('M-3 950 H49 L26 915 H-3Z', black)
    draw(ellipse(0, 931, 12, 12), '#192637', '#7d8295', 3)
    draw('M0 1160 L35 1127 L0 1094 L-3 1107 L19 1127 L-3 1147Z', '#f6c855', black, 3)
    duct('M-60 645 H529 L768 693 L891 667 L962 584 V397 L762 344 H-60Z', 344, 696, 'plain')
    duct('M-60 557 H494 L405 407 H-60Z', 407, 556, 'slats')
    draw('M-3 315 H702 L861 398 L538 388 L465 371 H-3Z', metal(307, 406))
    draw('M534 508 L673 550 L723 501 L595 439Z', black, '#454354', 8)
    rib(
      [
        [571, 492],
        [607, 513],
        [646, 519],
        [673, 496],
        [611, 466],
        [571, 492],
      ],
      11,
    )
    led('M749 585 L878 606', 19)
    rib(
      [
        [0, 613],
        [460, 613],
        [528, 624],
        [764, 670],
        [879, 651],
      ],
      7,
      f.black,
    )
  } else if (id === 'prius') {
    bezel(
      'M384 503 Q549 639 749 675 L796 635 L920 704 L882 550 Q861 516 810 503 L667 486 L530 507Z',
      490,
      709,
      () => {
        draw('M440 518 L649 502 L813 537 L892 671 L781 620 L715 663Z', metal(492, 650))
        projector(581, 555, 48, false)
        projector(713, 581, 63)
        line('M808 549 L877 642', gold, 21)
        led('M534 517 L662 500 L801 525', 10)
      },
    )
    duct('M-60 578 L422 539 L353 499 L-60 512Z', 497, 577, 'plain')
    rib(
      [
        [92, 539],
        [395, 528],
      ],
      5,
    )
    toyota(552, 72, true)
    duct('M-60 436 H371 Q420 435 447 392 L575 248 Q602 221 545 219 H-60Z', 218, 437, 'slats')
    duct('M633 369 L868 431 L807 306 L680 266Z', 265, 433, 'plain')
    projector(737, 325, 47, false)
    led('M660 358 L826 403', 17)
    line('M690 381 L851 422', gold, 12)
    rib(
      [
        [0, 195],
        [516, 195],
        [664, 199],
        [787, 224],
        [913, 240],
      ],
      7,
      f.black,
    )
  } else if (id === 'etron') {
    const frame = 'M-60 848 H393 L583 658 L507 402 L398 308 H-60Z'
    draw(frame, gradient(308, 848, '#46434d', '#1f202b', '#555668', '#191a23'), black, 37)
    clip(frame, () => {
      for (let y = 357; y < 841; y += 49) line(`M-3 ${y} H584`, metal(y - 9, y + 9), 19)
      for (let x = 65; x < 550; x += 92) {
        const bar = `M${x} 304 l${x * 0.097} 550`
        line(bar, '#10111a', 32)
        line(bar, metal(325, 861), 22)
        line(bar, '#d5d4df', 5)
      }
    })
    line(frame, metal(306, 851), 27)
    rib(
      [
        [0, 848],
        [393, 848],
        [583, 658],
        [507, 402],
        [398, 308],
        [0, 308],
      ],
      7,
    )
    for (const x of [-50, 50, 150]) {
      const ring = ellipse(x, 697, 66, 64)
      line(ring, black, 23)
      line(ring, pearl, 12)
    }
    bezel('M489 810 L947 856 L880 709 Q866 684 816 668 L626 648Z', 646, 855, () => {
      for (let i = 0; i < 5; i++) line(`M${626 + i * 46} ${708 + i * 5}l27 -28`, pearl, 14)
      led('M540 790 L904 822 L859 793 L696 774 L643 718', 17)
      led('M745 742 L826 749', 19)
      line('M866 726 L900 786', gold, 9)
    })
    duct('M666 599 L934 645 L870 351 L529 316Z', 315, 645, 'slats')
    draw('M690 583 L875 612 L821 408 L571 371 L607 411 L772 433 L816 568Z', metal(368, 612))
    rib(
      [
        [0, 236],
        [451, 236],
        [834, 289],
      ],
      12,
    )
  } else if (id === 'tundra') {
    const frame = 'M-60 1175 L486 1173 Q569 1173 569 1103 L524 763 Q512 700 441 700 H-60Z'
    draw(frame, black, black, 97)
    clip(frame, () => {
      for (let y = 761; y < 1157; y += 105) draw(`M-3 ${y} H573 v67 H-3Z`, metal(y, y + 67))
    })
    line(frame, metal(677, 1220), 77)
    rib(
      [
        [0, 1175],
        [486, 1173],
        [531, 1168],
        [560, 1143],
        [569, 1103],
        [524, 763],
        [511, 726],
        [478, 706],
        [441, 700],
        [0, 700],
      ],
      12,
    )
    toyota(957, 124)
    bezel('M622 1149 L906 1149 Q954 1149 954 1081 L934 862 L589 862Z', 858, 1152, () => {
      draw('M620 1118 H938 L911 914 H601Z', metal(912, 1119))
      projector(725, 1016, 87)
      line('M901 1095 L888 943', gold, 43)
      led('M646 1112 H871 L837 919 H621', 23)
      led('M628 884 H914', 12)
    })
    draw('M-5 563 H441 L626 812 H938 V535 L875 442 H-5Z', metal(440, 812), black, 9)
    duct('M-60 621 H491 L396 460 H-60Z', 460, 622, 'slats')
    duct('M642 678 H891 L846 495 H588Z', 494, 679, 'plain')
    projector(741, 584, 74, false)
    draw('M-5 439 L854 439 L793 353 H-5Z', gradient(353, 439, black, '#33333b'), black, 7)
    rib(
      [
        [0, 423],
        [829, 423],
        [927, 507],
      ],
      11,
      f.black,
    )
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
