// World space in mm. The tube sheet is drawn in (z, -y), with the first pass above the centreline.
const { min, max, hypot, sqrt, cos, sin, PI } = Math;
const shell = '壳体',
  bundle = '直管束',
  baffle = '弓形折流板',
  plate = '固定管板';
const channel = '管箱与分程隔板',
  bolts = '法兰与紧固件',
  saddle = '鞍式支座',
  cold = '管程接管',
  hot = '壳程接管';

// Shared by the solids, streamlines, dimension ends and camera targets.
export const boltCircle = (ro, lip) => ({
  pitch: ro + lip * 0.56,
  d: lip * 0.16,
  count: ro > 450 ? 28 : ro > 250 ? 20 : 16,
});

export function layout(p, r) {
  const ri = p.shell / 2,
    ro = ri + max(5, ri * 0.037),
    half = p.length * 500;
  const thick = max(14, ri * 0.115),
    lip = max(27, ri * 0.235);
  const chooseBore = (flow, rho) => min(ri * 0.255, max(ri * 0.126, 1000 * sqrt(flow / (rho * 1.8 * PI))));
  const tubeBore = chooseBore(r.coldFlow, p.coldRho);
  const shellBore = min(chooseBore(r.hotFlow, p.hotRho), 0.34 * r.actualBaffle, 0.14 * half);
  const inset = min(0.28 * half, max(1.58 * shellBore, min(0.56 * ri, 0.5 * r.actualBaffle)));
  const supportX = min(0.58 * half, half - inset - 2.2 * shellBore - 0.68 * min(0.5 * ro, 0.3 * half));
  const lugRadius = min(0.12 * ro, 0.065 * half);
  return { ri, ro, half, thick, lip, tubeBore, shellBore, inset, supportX, lugRadius };
}

function anchors(p, r) {
  const dims = layout(p, r);
  const { ri, ro, half, thick, tubeBore, shellBore, inset } = dims;
  const sheet = half + thick,
    tubeEnd = sheet + 2;
  const coldX = -sheet - 0.76 * ri,
    hotX = -half + inset;
  const tip = (bore) => ro + 0.53 * ri + 1.14 * bore * (0.35 + 0.07);
  const coldY = tip(tubeBore),
    hotY = tip(shellBore);
  const centers = Array.from({ length: r.baffles }, (_, i) => (i + 1) * r.actualBaffle - half);
  const rowPitch = (p.pitch * sqrt(3)) / 2;
  const edgeTrace = rowPitch <= p.od && ((4 * ri) / rowPitch + 3) * (r.baffles + 1) > 2800;
  return { ...dims, sheet, tubeEnd, coldX, hotX, coldY, hotY, centers, edgeTrace };
}

// Use measured model velocities, damped for readability. The visual clock is not a residence-time scale.
const pace = (v, ref) => 0.48 + (1.04 * v) / (v + ref);
const mix = (a, b, t) => a + (b - a) * t;
const mm = (v) => Number(v.toFixed(2)) + ' mm';
const temp = (v) => Number(v.toFixed(1)) + ' °C';

// Keep the traces in distinct rows of a pass. Reverse their order in the next pass
// so that turns inside the channel remain nested when seen in cross section.
function representativeTubes(p, r, g) {
  const groups = Array.from({ length: p.passes }, () => []);
  for (const t of r.points) groups[t.pass - 1].push(t);
  const limits = groups.map((group) => {
    const ys = group.map((t) => t.y);
    return [min(...ys), max(...ys)];
  });
  const used = new Set();
  return [0, -1, 1].map((lane) =>
    groups.map((group, i) => {
      const down = mix(...limits[i], 0.5 + (i % 2 ? lane : -lane) * 0.34);
      const z = (0.23 + lane * 0.29) * sqrt(g.ri ** 2 - down ** 2);
      let best,
        score = Infinity;
      for (const t of group) {
        const d = (t.x - z) ** 2 + (t.y - down) ** 2 + (used.has(t) ? 5 * g.ri ** 2 : 0);
        if (d < score) {
          best = t;
          score = d;
        }
      }
      // A one-tube pass still has room for multiple streamlines inside the bore.
      const offset = used.has(best) ? lane * r.di * 0.21 : 0;
      used.add(best);
      return [-best.y, best.x + offset];
    }),
  );
}

function tubePath(g, lane, pass) {
  const { ri, tubeEnd, coldX, coldY, tubeBore } = g;
  const z0 = lane * tubeBore * 0.34;
  const neck = (sign) => {
    const [y, z] = sign > 0 ? pass[0] : pass.at(-1);
    const top = sign * sqrt(ri ** 2 - z0 ** 2);
    const points = [
      [coldX, sign * coldY, z0],
      [coldX, top, z0],
    ];
    // Stay in the channel until fully aligned with the projected tube mouth.
    for (let j = 1; j <= 8; j++) {
      const t = j / 8;
      points.push([
        mix(coldX, -tubeEnd - 0.08 * ri, t * t),
        mix(top, y, 1 - (1 - t) ** 2),
        mix(z0, z, 1 - (1 - t) ** 2),
      ]);
    }
    return points;
  };
  const path = neck(1);
  for (let i = 0; i < pass.length; i++) {
    const [y, z] = pass[i],
      dir = i % 2 ? -1 : 1;
    path.push([-dir * tubeEnd, y, z], [dir * tubeEnd, y, z]);
    if (i === pass.length - 1) break;
    const [yn, zn] = pass[i + 1];
    // Half-ellipse in the open chamber on the correct side of the pass partition.
    const reach = min((0.64 + lane * 0.1) * ri, 0.61 * hypot(y - yn, z - zn));
    for (let j = 1; j < 12; j++) {
      const a = (j * PI) / 12,
        t = (1 - cos(a)) / 2;
      path.push([dir * (tubeEnd + reach * sin(a)), mix(y, yn, t), mix(z, zn, t)]);
    }
  }
  return path.concat(neck(-1).reverse());
}

// Cross-flow corridor on the triangular lattice. A straight 30° lane is clear when
// p·cos(30°) > do. For tighter pitches, walk the perpendicular bisectors between
// neighbouring tubes instead, including the extra clearance around the centre divider.
function corridor(p, g, lane) {
  const { ri, shellBore } = g;
  const pitch = p.pitch,
    dy = (pitch * sqrt(3)) / 2,
    y0 = max((p.od + 10) / 2, pitch / 2);
  const sign = lane < 0 ? -1 : 1,
    radius = ri - (g.edgeTrace ? 1.9 + 0.38 * lane : 5);
  const path = [];
  if (g.edgeTrace) {
    // With very dense, long bundles, trace the outer clear lane. Use a vertex at
    // each tie rod's angular station and keep every chord outside the tube envelope.
    const step = sqrt(48 / ri);
    path.push([0, sign * radius], [radius * sin(0.21), sign * radius * cos(0.21)]);
    const end = 1.03,
      n = Math.ceil((end - 0.21) / step);
    for (let i = 1; i <= n; i++) {
      const a = mix(0.21, end, i / n);
      path.push([radius * sin(a), sign * radius * cos(a)]);
    }
  } else if (dy > p.od) {
    const shift = lane > 0 && ri > 3 * pitch ? -pitch : 0;
    const intercept = pitch / 2 - y0 / sqrt(3) + shift;
    const slope = 1 / sqrt(3);
    const endY =
      (sqrt((1 + slope * slope) * radius * radius - intercept * intercept) - slope * intercept) / (1 + slope * slope);
    // Round the change of slope at mid-height only within the clear divider
    // lane. Outside this strip the line stays exactly between adjacent rows.
    if (g.centers.length < 88) {
      const h = min(y0 - p.od / 2 - 0.5, 0.2 * endY);
      for (const fraction of [0, 0.5, 1]) {
        path.push([fraction * h, sign * (intercept + (slope * h * (1 + fraction ** 2)) / 2)]);
      }
    } else path.push([0, sign * intercept]);
    for (const fraction of [0.32, 0.62, 1]) {
      const y = fraction * endY;
      path.push([y, sign * (intercept + slope * y)]);
    }
  } else {
    const shift = lane > 0 ? (pitch - p.od) * 0.13 : 0;
    path.push([0, (sign * pitch) / 2 + shift]);
    for (let row = 0; y0 + row * dy < ri + 2 * dy; row++) {
      const y = y0 + row * dy,
        z = row % 2 ? shift : (sign * pitch) / 2 + shift;
      path.push([y - dy / 3, z], [y + dy / 3, z]);
      if (hypot(y + dy / 3, z) >= radius) break;
    }
    // Clip at a clear annulus, 5 mm inside the shell, 5 mm outside the bundle.
    const outside = path.findIndex(([y, z]) => hypot(y, z) >= radius);
    const [y0a, z0] = path[outside - 1],
      [y1, z1] = path[outside];
    let a = 0,
      b = 1;
    for (let i = 0; i < 32; i++) {
      const t = (a + b) / 2;
      if (hypot(mix(y0a, y1, t), mix(z0, z1, t)) < radius) a = t;
      else b = t;
    }
    path.length = outside;
    path.push([mix(y0a, y1, a), mix(z0, z1, a)]);
  }
  const [endY, endZ] = path.at(-1);
  const gateY = min((0.68 + lane * 0.07) * ri, endY * 0.96);
  const j = path.findIndex(([y]) => y >= gateY);
  const [u, v] = path[j - 1],
    [s, t] = path[j];
  const gate = [gateY, mix(v, t, (gateY - u) / (s - u))];
  const inner = [...path.slice(0, j), gate];
  const outer = [gate, ...path.slice(j).filter(([y]) => y > gateY)];
  // Bend around the outer tube row to reach the actual nozzle axis without touching the tubes.
  const z0 = lane * shellBore * 0.31;
  const from = Math.atan2(endZ, endY),
    to = Math.asin(z0 / radius);
  const n = Math.max(1, Math.ceil(Math.abs(to - from) / 0.14));
  for (let i = 1; i <= n; i++) {
    const a = mix(from, to, i / n);
    outer.push([radius * cos(a), radius * sin(a)]);
  }
  return { inner, outer, z0 };
}

function shellPath(p, r, g, lane) {
  const { ri, hotX, hotY, centers } = g;
  const { inner, outer, z0 } = corridor(p, g, lane);
  const halfWidth = min(10, max(4, ri * 0.03)) / 2;
  const window = halfWidth + 0.045 * r.actualBaffle;
  const mirror = ([y, z]) => [-y, z];
  const down = inner.slice().reverse().concat(inner.slice(1).map(mirror));
  const up = down.slice().reverse();
  const yWall = sqrt(ri ** 2 - z0 ** 2);
  const path = [
    [hotX, hotY, z0],
    [hotX, yWall, z0],
  ];
  function span(x0, x1, section) {
    let length = 0;
    const distance = section.map(([y, z], i) => {
      if (i) length += hypot(y - section[i - 1][0], z - section[i - 1][1]);
      return length;
    });
    // Ease into the axial crossing at each window. Only subdivide existing
    // clearance-tested chords in (y,z), never fit a spline through tube walls.
    const detail = centers.length < 88 && section.length <= 16;
    const add = (t, y, z) => {
      const progress = Math.acos(1 - 2 * t) / PI;
      path.push([mix(x0, x1, progress), y, z]);
    };
    add(0, ...section[0]);
    for (let i = 1; i < section.length; i++) {
      const t = distance[i] / length;
      if (detail && (i === 1 || i === section.length - 1)) {
        const [a, b] = section[i - 1],
          [c, d] = section[i];
        const fractions = i === 1 ? [0.025, 0.15, 0.45] : [0.55, 0.85, 0.975];
        for (const f of fractions) add(mix(distance[i - 1] / length, t, f), mix(a, c, f), mix(b, d, f));
      }
      add(t, ...section[i]);
    }
  }
  // Every baffle is crossed axially at a constant (y,z) over its full thickness.
  span(hotX, centers[0] - window, outer.slice().reverse().concat(down.slice(1)));
  for (let i = 1; i < centers.length; i++) {
    span(centers[i - 1] + window, centers[i] - window, i % 2 ? up : down);
  }
  const tail = outer.map(mirror);
  span(centers.at(-1) + window, -hotX, centers.length % 2 ? tail : down.concat(tail.slice(1)));
  path.push([-hotX, -yWall, z0], [-hotX, -hotY, z0]);
  return path;
}

function measurement(p, r, g) {
  const { ri, half, sheet, tubeEnd, centers } = g;
  const result = [
    {
      a: [-half, 1.29 * ri, 0],
      b: [half, 1.29 * ri, 0],
      text: '有效管长 ' + mm(half * 2),
      views: ['overview', 'tubes', 'supports'],
    },
    { a: [-sheet, ri, 0], b: [-sheet, -ri, 0], text: '壳体内径 ' + mm(2 * ri), views: ['plate'] },
    { a: [-sheet - 1.52 * ri, 0, ri], b: [-sheet, 0, ri], text: '前管箱筒节示意长 ' + mm(1.52 * ri), views: ['head'] },
  ];
  const i = Math.max(0, Math.floor(centers.length / 2) - 1);
  const right = centers[i + 1] ?? half;
  result.push({
    a: [centers[i], 1.08 * ri, 0],
    b: [right, 1.08 * ri, 0],
    text: (centers.length > 1 ? '板中心距 ' : '端部间距 ') + mm(r.actualBaffle),
    views: ['shell'],
  });
  const lower = r.points.at(-1);
  result.push({
    a: [-tubeEnd, -lower.y - p.od / 2, lower.x],
    b: [-tubeEnd, -lower.y + p.od / 2, lower.x],
    text: '管外径 ' + mm(p.od),
    views: ['plate'],
  });
  if (g.pair) result.push(g.pair);
  return result;
}

// Pick an actual pair near the centre, including when passes or pitch change.
function pitchPair(p, r, g) {
  const rows = new Map();
  let best = Infinity,
    pair;
  for (const t of r.points) {
    if (!rows.has(t.y)) rows.set(t.y, new Map());
    const row = rows.get(t.y);
    const j = Math.round((2 * t.x) / p.pitch);
    const neighbour = row.get(j - 2) ?? row.get(j + 2);
    if (neighbour) {
      const score = t.y ** 2 + ((t.x + neighbour.x) / 2) ** 2;
      if (score < best) {
        best = score;
        const [a, b] = [t, neighbour].sort((l, r) => l.x - r.x).map((v) => [-g.tubeEnd, -v.y, v.x]);
        pair = { a, b, text: '管心距 ' + mm(p.pitch), views: ['plate'] };
      }
    }
    row.set(j, t);
  }
  return pair;
}

function modes(p, r, g, tubes) {
  const { ri, ro, half, sheet, tubeEnd, hotX, hotY, coldX, coldY, centers, lip, supportX, lugRadius } = g;
  const zoom = min(8, max(1.3, half / (2.5 * ri)));
  // Shift the target towards the near plenum in a three-quarter view. On a
  // short, large-diameter exchanger also leave room below the saddle feet.
  const compact = max(0, 1 - half / (5 * ri));
  const centerX = -0.193 * half - 0.25 * ri * compact;
  const fit = max(1, 1.12 - 0.17 * compact);
  const middle = Math.floor((centers.length - 1) / 2);
  const x = centers[middle];
  const baffleEdge = (i) => [centers[i], ((i % 2 ? 1 : -1) * (ri - 2)) / 2, ((ri - 2) * sqrt(3)) / 2];
  const endA = middle,
    endB = centers.length === 1 ? null : middle + 1;
  const first = tubes[0],
    last = tubes.at(-1);
  const label = (part, title, point, value) => ({ part, title, point, value });
  const [, ty, tz] = g.pair?.a ?? [-tubeEnd, ...first];
  const radius = p.od / 2,
    inside = r.di / 2;
  const mouth = (a, d = (radius + inside) / 2) => [-tubeEnd, ty + d * cos(a), tz + d * sin(a)];
  const hotIn = label(hot, '热侧入口', [hotX, hotY, 0], temp(r.hotIn));
  const hotOut = label(hot, '热侧出口', [-hotX, -hotY, 0], '校核 ' + temp(r.rating.hotOut));
  const coldIn = label(cold, '冷侧入口', [coldX, coldY, 0], temp(r.coldIn));
  const coldOut = label(cold, '冷侧出口', [coldX, -coldY, 0], '校核 ' + temp(r.rating.coldOut));
  const topTube = label(bundle, '首程管口', [-tubeEnd, ...first], p.tubes / p.passes + ' 根并联');
  const lowerTube = label(bundle, '末程管口', [-tubeEnd, ...last], '第 ' + p.passes + ' 程');
  const entryGap = -r.partitionY[0];
  const divider = label(
    channel,
    '分程隔板',
    [coldX, entryGap, Math.abs(entryGap) * Math.tan(0.39)],
    '前端 ' + p.passes / 2 + ' 块',
  );
  const gapLabel = (i) => label(baffle, i % 2 ? '上部窗口' : '下部窗口', baffleEdge(i), '第 ' + (i + 1) + ' 块');
  const spare = r.points
    .filter((t) => ![first, last].some(([y, z]) => y === -t.y && z === t.x))
    .reduce((best, t) => (!best || t.x < best.x ? t : best), null);
  const collar = ro + lip;
  const { pitch, count } = boltCircle(ro, lip);
  const angle = (1.5 + 1 / count) * PI;
  const width = min(0.5 * ro, 0.3 * half);
  const anchor = (side) => [side * supportX + 0.38 * width, -1.96 * ro + min(width * 0.12, ro * 0.055), 0.938 * ro];
  return [
    {
      id: 'overview',
      title: '冷热流路',
      pose: [[centerX, -0.13 * ri, 0], -0.57, 0.39, fit],
      cut: true,
      flow: ['hot', 'cold'],
      labels: [
        coldIn,
        coldOut,
        hotIn,
        hotOut,
        label(bundle, '直管束', [0, ...first], p.tubes + ' 根 · ' + p.passes + ' 程'),
      ],
      hint: '热流体在壳内横掠管束，冷流体在管内折返。出口温度按现有结构校核，流线表示通路，动画速度随流速变化。',
    },
    {
      id: 'tubes',
      title: '管程折返',
      pose: [[half * 0.05, 0, 0], 0.35, 0.2, 1.05],
      cut: true,
      hide: [shell, baffle, hot, saddle],
      flow: ['cold'],
      labels: [
        coldIn,
        coldOut,
        label(bundle, '第一程', [-0.35 * half, ...first], '向右 · ' + r.tubeVelocity.toFixed(2) + ' m/s'),
        label(
          channel,
          '后管箱',
          [sheet + 0.52 * ri, (first[0] + tubes[1][0]) / 2, (first[1] + tubes[1][1]) / 2],
          '折回第二程',
        ),
        label(bundle, '末程', [0.35 * half, ...last], '向左 · ' + r.tubeDp.toFixed(2) + ' kPa 总压降'),
      ],
      hint: `冷流体先从上部流向右端，再经管箱折返。每程有 ${p.tubes / p.passes} 根管并联，串联 ${p.passes} 程后回到左下方。`,
    },
    {
      id: 'shell',
      title: '壳程折流',
      detail: {
        part: baffle,
        label: '窗口',
        title: '弓形板与折流窗口',
        point: [x, (middle % 2 ? 1 : -1) * 0.43 * ri, 0.16 * ri],
        yaw: -0.74,
        pitch: 0.13,
        height: 1.86 * ri,
        labels: [
          gapLabel(middle),
          label(baffle, '弓形板', [x, 0, 0.44 * ri], '引导横流'),
          label(
            baffle,
            '定距套管',
            [x - min(0.31 * ri, 0.5 * r.actualBaffle), (ri - 6) * sin(0.21), (ri - 6) * cos(0.21)],
            '固定板间距',
          ),
        ],
        dimensions: [
          {
            a: [x, ((middle % 2 ? 1 : -1) * (ri - 2)) / 2, 0],
            b: [x, (middle % 2 ? 1 : -1) * (ri - 2), 0],
            text: '弓形缺口高 ' + mm((ri - 2) / 2),
          },
        ],
        hint: '沿板缘观察，上下交错的缺口让壳程流体横掠管束。拉杆和定距套管保持板间距。此处已隐去换热管。',
      },
      pose: [
        [x, 0, 0],
        -min(0.42, max(0.15, (0.33 * r.actualBaffle) / ri)),
        0.16,
        min(zoom * 1.12, 8, max(1, half / (2.5 * r.actualBaffle))),
      ],
      cut: true,
      hide: [bundle, saddle],
      flow: ['hot'],
      labels: [
        gapLabel(endA),
        endB === null ? hotOut : gapLabel(endB),
        label(baffle, '弓形板', [x, (middle % 2 ? -1 : 1) * 0.76 * ri, 0.54 * ri], '共 ' + r.baffles + ' 块'),
        label(baffle, '定距套管', [x - 0.5 * r.actualBaffle, (ri - 6) * sin(0.21), (ri - 6) * cos(0.21)], '套在拉杆上'),
        label(shell, '横流区', [x - 0.5 * r.actualBaffle, 0, 0.34 * ri], r.shellVelocity.toFixed(2) + ' m/s'),
        label(
          shell,
          '壳程压降',
          [x + 0.5 * r.actualBaffle, -ri * cos(0.39), ri * sin(0.39)],
          r.shellDp.toFixed(2) + ' kPa',
        ),
      ],
      hint:
        (g.edgeTrace ? '密排长管束沿外缘示踪，观察热流体交替穿过窗口。' : '已隐去直管，观察热流体如何通过弓形缺口。') +
        '减小板间距会缩小横流面积，比较流速和壳程压降的变化。',
    },
    {
      id: 'plate',
      title: '管板排管',
      detail: {
        part: plate,
        label: '管口',
        title: '管口与管板',
        refine: true,
        point: [-tubeEnd, ty, tz + (g.pair ? p.pitch / 2 : 0)],
        yaw: -PI / 2 + 0.22,
        pitch: 0.09,
        height: p.pitch * 4.8,
        labels: [
          label(bundle, '管壁', mouth(-0.8), '厚 ' + mm(radius - inside)),
          label(bundle, '管内流道', mouth(PI, inside), '内径 ' + mm(r.di)),
          ...(g.pair
            ? [
                label(plate, '管桥', [-sheet, ty, tz + p.pitch / 2], '管外壁净距 ' + mm(p.pitch - p.od)),
                label(bundle, '相邻管口', [-tubeEnd, ty, tz + p.pitch + (radius + inside) / 2], '外径 ' + mm(p.od)),
              ]
            : []),
        ],
        dimensions: [
          { a: mouth(0, inside), b: mouth(PI, inside), text: '管内径 ' + mm(r.di) },
          ...(g.pair ? [g.pair] : []),
        ],
        hint: '观察管壁和管板之间的连接。管心距减去管外径得到相邻管外壁的净距。改变管径或壁厚，再比较管内流速。',
      },
      pose: [[-sheet, 0, 0], -PI / 2, 0, min(8, zoom * 1.12 - 0.1 * compact)],
      cut: true,
      hide: [channel, bolts, cold, hot, saddle, shell, baffle],
      flow: [],
      labels: [
        topTube,
        lowerTube,
        label(plate, '螺柱孔', [-sheet, pitch * cos(angle), pitch * sin(angle)], '外圈 ' + count + ' 孔'),
        label(plate, '分程带', [-sheet, entryGap, -0.5 * sqrt(ri ** 2 - entryGap ** 2)], '预留 10 mm'),
        ...(spare ? [label(bundle, '换热管', [-tubeEnd, -spare.y, spare.x], '内径 ' + mm(r.di))] : []),
      ],
      hint: `从左端正视管板。外圈供螺柱穿过，内圈排列 ${p.tubes} 根换热管。分程带为隔板留出密封位置。`,
    },
    {
      id: 'head',
      title: '管箱剖面',
      pose: [[coldX, 0, 0], -0.54, 0.18, max(1, zoom * 0.88)],
      cut: true,
      flow: ['cold'],
      labels: [
        coldIn,
        coldOut,
        divider,
        topTube,
        lowerTube,
        label(
          bolts,
          '隔板垫片',
          [-sheet - 1.52 * ri - 0.055 * g.thick, entryGap, Math.abs(entryGap) * Math.tan(0.39)],
          '防止串流',
        ),
      ],
      hint:
        p.passes === 2
          ? '水平隔板把进出口分到上下两腔。跟踪上部入口与下部回流，观察冷流体为何不能直接短路。'
          : '左管箱除进出口外，还承担偶数程到下一奇数程的折返。两端隔板交错布置，使冷流体依次通过各程。',
    },
    {
      id: 'supports',
      title: '整机支承',
      pose: [[centerX, -0.19 * ri, 0], -0.59, 0.23, fit],
      cut: false,
      flow: [],
      labels: [
        label(saddle, '固定鞍座', anchor(-1), '圆孔定位'),
        label(saddle, '滑动鞍座', anchor(1), '轴向长圆孔'),
        label(bolts, '前端法兰', [-sheet - 1.52 * ri, 0, collar], '螺柱压紧'),
        label(shell, '起吊耳板', [supportX, ro + 2.27 * lugRadius, 0.21 * lugRadius], '弧形补强垫板'),
        label(shell, '换热器壳体', [0, 0.6 * ro, 0.8 * ro], '内径 ' + mm(ri * 2)),
        label(channel, '后管箱', [sheet + 0.52 * ri, 0, ro], '平盖可拆'),
      ],
      hint: '左鞍座固定筒体，右鞍座允许筒体受热后沿轴向伸长。点选鞍式支座，放大观察底板上的长圆孔。',
    },
  ];
}

export function scenes(p, r) {
  const g = anchors(p, r);
  g.pair = pitchPair(p, r, g);
  const tubes = representativeTubes(p, r, g);
  const flows = [];
  for (const [i, lane] of [0, -1, 1].entries()) {
    const style = lane === 0 ? { primary: true, weight: 1.2 } : { weight: 0.68 };
    flows.push(
      {
        kind: 'hot',
        points: shellPath(p, r, g, lane),
        speed: pace(r.shellVelocity, 8 / (978 * 0.0192)),
        ...style,
        ...(lane ? { views: ['shell'] } : {}),
      },
      {
        kind: 'cold',
        points: tubePath(g, lane, tubes[i]),
        speed: pace(r.tubeVelocity, 17 / (996 * 72 * PI * 0.0075 ** 2)),
        ...style,
        ...(lane ? { views: ['tubes', 'head'] } : {}),
      },
    );
  }
  return { views: modes(p, r, g, tubes[0]), flows, dimensions: measurement(p, r, g) };
}
