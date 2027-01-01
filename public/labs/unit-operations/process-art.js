// The stage controls own the clock. Tracers represent instantaneous flow at
// the selected operating point; the model alone advances filtration time.
let serial = 0;
const repeat = (n, draw) => Array.from({ length: n }, (_, i) => draw(i)).join('');
const fmt = (v) =>
  v && (Math.abs(v) < 0.01 || Math.abs(v) >= 10000) ? v.toExponential(1) : String(Number(v.toFixed(2)));
const ink = 'var(--ink, #223947)';
const rule = 'var(--muted, #587180)';
const edge = '#273e4f';
const gradient = (name, palette, vertical = false) =>
  '<linearGradient id="@' +
  name +
  '" x2="' +
  (vertical ? 0 : 1) +
  '" y2="' +
  (vertical ? 1 : 0) +
  '">' +
  palette
    .split(' ')
    .map((c, i, a) => '<stop offset="' + i / (a.length - 1) + '" stop-color="#' + c + '"/>')
    .join('') +
  '</linearGradient>';
const steel = '40596e 7992a6 dbe8ef f9fcff c2d4dd 8ba2b3 627d94 435a6d 91aabc';
const blue = '13374f 216081 398ca3 83c1ce 499aae 257990 1a5873 12384e 336481';
const bronze = '794019 c88030 f5c473 ffe6a2 d7994c a46026 6d371c';
const water = '18516e 1986a6 41afc8 7ed4dc 48b6cf 268eae 196784';
const defs = `<defs>
 ${gradient('steel', steel)}${gradient('band', steel, true)}
 ${gradient('blue', blue)}${gradient('trim', blue, true)}
 ${gradient('gold', bronze)}${gradient('copper', bronze, true)}
 ${gradient('water', water, true)}${gradient('glass', '468eac b3f1fc e1fafe 78cee9 4aabcb 288db3 286384')}
 ${gradient('mix', 'b56e32 f2b25c ffd688 ffdc95 f1ac59 b57532')}
 ${gradient('cake', 'cf904a b06829 9b5621 854219', true)}
 <radialGradient id="@shade"><stop stop-color="#102736" stop-opacity=".32"/><stop offset="1" stop-color="#172f3e" stop-opacity="0"/></radialGradient>
 <pattern id="@cloth" width="9" height="9" patternUnits="userSpaceOnUse">
  <rect width="9" height="9" fill="#f5ecce"/><path d="M-4 4L4 -4 M0 9L9 0 M5 13L13 5 M0 0L9 9" stroke="#85582b" stroke-width="1.6"/>
 </pattern>
 <pattern id="@grains" width="61" height="33" patternUnits="userSpaceOnUse">
  ${repeat(40, (i) => `<circle cx="${1 + ((i * 17) % 60)}" cy="${2 + ((i * i * 3 + i * 7) % 29)}" r="${1 + (i % 5) * 0.37}" fill="${['#502a18', '#ffe4a0', '#8d431d'][i % 3]}" opacity=".58"/>`)}
 </pattern>
 <pattern id="@thread" width="9" height="6" patternUnits="userSpaceOnUse">
  <path d="M-1 6L10 0" stroke="#3e301f" stroke-width="1.2"/>
 </pattern>
</defs>`;
function rect(x, y, w, h, fill, stroke = edge, rx = 0) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="1.4"/>`;
}
function path(d, fill, stroke = edge, width = 1.4) {
  return `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" stroke-linejoin="round"/>`;
}
function line(d, stroke, width = 1.5) {
  return path(d, 'none', stroke, width);
}
function circle(x, y, r, fill, stroke = 'none', width = 1) {
  return `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`;
}
function text(x, y, value, anchor = 'middle') {
  return `<text x="${x}" y="${y}" fill="${ink}" text-anchor="${anchor}" font-size="24" font-weight="600">${value}</text>`;
}
function shadow(x, y, w) {
  return `<ellipse cx="${x}" cy="${y}" rx="${w}" ry="15" fill="url(#@shade)"/>`;
}
function trace(d, speed, color = '#dbffff', width = 3, pattern = '17 78', offset = 0) {
  return `<path d="${d}" data-speed="${speed}" data-offset="${offset}" fill="none" stroke="${color}" stroke-width="${width}" stroke-dasharray="${pattern}" stroke-linecap="round"/>`;
}
function collar(x, y, w, h, paint = 'url(#@steel)') {
  return rect(x - w / 2, y, w, h, paint, edge, 2) + line(`M${x - w / 2 + 2} ${y + 1.6}h${w - 4}`, '#fff9', 1);
}
function bolt(x, y) {
  return `<g transform="translate(${x} ${y})">${circle(0, 1, 8, edge)}
 ${path('M-7 0l3.5 -6h7L7 0 3.5 6h-7Z', 'url(#@band)')}
 ${circle(0, 0, 3.2, '#697c8a', '#e5edf3')}</g>`;
}
function flange(x, y, h) {
  return `<g transform="translate(${x} ${y})">
 ${rect(-21, -h + 4, 42, 2 * h - 8, edge)}
 ${[-19, 3].map((dx) => rect(dx, -h, 16, 2 * h, 'url(#@trim)', edge, 3)).join('')}
 ${[-1, 1]
   .map((s) => {
     const by = s * (h - 11);
     return (
       rect(-34, by - 4.5, 68, 9, 'url(#@band)') +
       rect(-30, by - 8, 11, 16, 'url(#@band)', edge, 2) +
       rect(19, by - 8, 11, 16, 'url(#@band)', edge, 2)
     );
   })
   .join('')}</g>`;
}
function support(x, top, bottom) {
  return (
    shadow(x, bottom, 89) +
    rect(x - 20, top, 40, bottom - top - 7, 'url(#@blue)') +
    path(`M${x - 40} ${bottom - 10}l20 -34v34zM${x + 40} ${bottom - 10}l-20 -34v34z`, 'url(#@trim)') +
    collar(x, bottom - 10, 103, 10, 'url(#@band)') +
    [-40, 40].map((dx) => rect(x + dx - 5, bottom - 16, 10, 6, 'url(#@steel)')).join('')
  );
}
function sight(x, level, bottom) {
  const top = 112;
  return `<g transform="translate(${x} 0)">
 ${rect(-13, top, 26, bottom - top, '#c0e2ed66', '#748f9d', 4)}
 ${rect(-10, level, 20, bottom - level + 10, 'url(#@glass)', 'none')}
 <ellipse cx="0" cy="${level}" rx="10" ry="3" fill="#9feaf5" stroke="#12668c" stroke-width="1.6"/>
 ${line('M-6 115V' + (bottom - 7), '#ffffffcf', 2)}
 ${repeat(15, (i) => line(`M13 ${119 + i * 8}h${i % 5 ? 6 : 11}`, rule, i % 5 ? 1 : 2))}
 ${collar(0, top - 4, 31, 7)}
 ${collar(0, bottom - 19, 30, 20, 'url(#@gold)')}
 ${collar(0, bottom - 8, 42, 10)}
 </g>`;
}
// Four piezometer levels on a uniform horizontal pipe. The vertical scale
// compresses with total head loss; the ratio of local to distributed drop
// is preserved. The single valve stands for all fittings, not a valve law.
// https://nvlpubs.nist.gov/nistpubs/TechnicalNotes/NIST.TN.2294.pdf
function pipeline(p, r) {
  const y = 338,
    bore = 44 + 14 * Math.tanh(Math.log(p.diameter / 50)),
    top = y - bore - 16;
  const span = (100 * r.head) / (r.head + 0.38),
    relative = r.along / r.head;
  const level = (x) => 222 - span + span * ((relative * (x - 102)) / 637 + (x > 425 ? 1 - relative : 0));
  const gate = 0.7 * Math.sqrt(p.local / (3 + p.local));
  const gateY = y - bore + 2 * bore * gate;
  const speed = 28 + (182 * r.velocity) / (1.7 + r.velocity);
  const turbulence = Math.min(1, Math.max(0, (r.reynolds - 2000) / 2000));
  const stream = repeat(9, (i) => {
    const u = (i - 4) / 5;
    const yi = y + u * bore,
      yc = yi + gate * bore * (1 - u);
    const wave = turbulence * (4 - 2 * Math.abs(u));
    const d = `M42 ${yi} q33 ${wave} 58 0 t58 0t58 0t58 0t58 0 C380 ${yi} 386 ${yc} 430 ${yc} S501 ${yi + wave} 572 ${yi} q28 ${-wave} 56 0t56 0t56 0t56 0`;
    const gradient = turbulence * (1 - 0.24 * Math.abs(u)) + (1 - turbulence) * (1 - u * u);
    return (
      line(d, '#c9f5f949', 1.2) +
      trace(d, speed * gradient, '#e2ffffcb', 2.5, i % 2 ? '7 59 16 24' : '21 45 3 43', i * 32)
    );
  });
  const cursor = level(425);
  const headLine = `M102 ${level(102)} L425 ${cursor}v${span * (1 - relative)}L739 ${level(739)}`;
  // Extend the upstream gradient past the valve stem so the local step
  // remains visible even when the bonnet hides the actual drop.
  const step = (span * r.minor) / r.head;
  const end = level(507);
  const height = bore * gate;
  const eddy = `M455 ${y - bore + height * 1.3}c54 1 62 ${-height} 11 ${-height}q-22 0 -7 ${height * 0.61}t28 -1`;
  const arrow = `M55 ${y}h86m-15 -12l15 12 -15 12M692 ${y}h86m-15 -12l15 12 -15 12`;
  return `<title>管路阻力与测压管水头线</title>
 <desc>测压管液位差按沿程和局部水头损失分配。阀件代表合计局部阻力。管径、液位和流速采用示意比例。</desc>
 ${support(216, y + bore + 8, 458)}${support(629, y + bore + 8, 458)}
 <g stroke-dasharray="7 5">${line(headLine, rule, 2)}</g>
 ${[102, 314, 551, 739].map((x) => sight(x, level(x), top)).join('')}
 ${rect(40, top, 760, 2 * (bore + 16), 'url(#@band)', edge, 6)}
 ${[216, 629].map((x) => rect(x - 22, top - 6, 44, 2 * bore + 44, 'url(#@trim)', edge, 4)).join('')}
 ${[364, 486].map((x) => flange(x, y, bore + 42)).join('')}
 ${circle(425, y, bore + 49, 'url(#@trim)', edge, 2)}
 ${circle(425, y, bore + 33, 'url(#@blue)', edge, 2)}
 ${[-1, 1].map((s) => bolt(425 + s * 37, y - bore - 19) + bolt(425 + s * 37, y + bore + 19)).join('')}
 ${path('M380 269L391 209H459L470 269Z', 'url(#@blue)')}
 ${collar(425, 203, 99, 12, 'url(#@band)')}${collar(425, 215, 99, 12, 'url(#@band)')}
 ${[389, 461].map((x) => collar(x, 195, 12, 39)).join('')}
 ${collar(425, 171, 45, 33, 'url(#@blue)')}${collar(425, 167, 53, 9)}
 ${collar(425, 92, 18, 76, 'url(#@gold)')}${rect(416, 94, 18, 72, 'url(#@thread)', 'none')}
 <ellipse cx="425" cy="120" rx="75" ry="16" fill="none" stroke="#8e401e" stroke-width="10"/>
 ${line('M351 120H499M384 106L464 134M386 134L463 106', '#ae5427', 6)}
 <ellipse cx="425" cy="116" rx="75" ry="16" fill="none" stroke="#e88a39" stroke-width="6"/>
 ${collar(425, 109, 36, 17, 'url(#@gold)')}${collar(425, 94, 20, 16)}
 ${rect(40, y - bore - 5, 760, bore * 2 + 10, '#e49b4d', edge)}
 ${rect(40, y - bore, 760, bore * 2, 'url(#@water)', edge)}
 ${stream}
 ${height > 7 && turbulence > 0 ? line(eddy, '#d8ffff5e', 1.3) + trace(eddy, speed * 0.37, '#d2fdffb5', 2, '9 24') : ''}
 ${line(arrow, '#16537988', 8)}${line(arrow, '#eeffff', 4)}
 ${rect(402, 233, 46, gateY - 233, 'url(#@steel)', edge, 3)}
 ${rect(408, 230, 34, gateY - 230, 'url(#@gold)', edge, 3)}
 ${collar(425, gateY - 7, 46, 8, 'url(#@copper)')}
 ${[40, 785].map((x) => rect(x, top - 6, 15, (bore + 22) * 2, 'url(#@trim)', edge, 3)).join('')}
 <g data-labels>
  ${
    step > 1
      ? `<g stroke-dasharray="4 4">${line('M441 ' + (level(441) - step) + ' L507 ' + (end - step), rule)}</g>` +
        line(`M498 ${end - step}h18m-9 0v${step}m-9 0h18`, rule, 2.4)
      : ''
  }
  ${text(200, 90, '沿程损失  ' + fmt(r.along) + ' m')}${text(648, 90, '局部损失  ' + fmt(r.minor) + ' m')}
  ${text(181, 500, '内径  ' + fmt(p.diameter) + ' mm')}${text(425, 500, '等效阀件  Σζ ' + fmt(p.local))}
  ${text(668, 500, r.regime + '  ' + fmt(r.velocity) + ' m/s')}
 </g>`;
}
// Closed pressure filter with a cloth on a perforated support. The upper
// deposit follows dry solids per area; the model has no wet cake density,
// so we never present the illustrative thickness as a measured length.
// https://www.gunt.de/images/download/Cat_5_english.pdf
function pressureDial(pressure) {
  const angle = -127 + (254 * pressure) / (pressure + 100);
  return `<g transform="translate(438 121)">
 ${collar(0, 22, 20, 47, 'url(#@gold)')}${collar(0, 47, 36, 12)}
 ${circle(0, 0, 51, 'url(#@band)', edge, 2)}${circle(0, 0, 43, '#f8f7eb', edge, 2)}
 ${repeat(29, (i) => `<path transform="rotate(${-127 + (i * 254) / 28})" d="M0 -39v${i % 4 ? 5 : 10}" stroke="${i > 24 ? '#bd5427' : edge}" stroke-width="${i % 4 ? 1.4 : 2.4}"/>`)}
 <path d="M-2 10 L0 -36 L2 10Z" fill="#bf5628" stroke="#bf5628" stroke-width="2" transform="rotate(${angle})"/>
 ${circle(0, 0, 5, edge)}${circle(0, 0, 2, 'url(#@steel)')}
 </g>`;
}
function filter(p, r) {
  const solidsPerArea = (p.solids * r.volume) / 1000 / p.area;
  const cakeHeight = (79 * solidsPerArea) / (solidsPerArea + 2.2);
  const surface = 322 - cakeHeight;
  const collected = 505 - (108 * r.volume) / (r.volume + 145);
  const speed = 20 + (119 * r.rate) / (r.rate + 10);
  const flux = 16 + (74 * r.flux) / (r.flux + 10);
  const feed = 'M44 109H216Q248 109 248 141V193';
  const drain = 'M460 355H626Q664 355 664 392';
  const rateTrace = trace(drain, speed);
  const trajectories = repeat(14, (i) => {
    const x = 190 + i * 21;
    const stripe = `M${x} 183q${((i % 3) - 1) * 15} 27 0 54V${surface}`;
    return (
      trace(stripe, flux * (0.77 + (i % 5) * 0.05), '#824720ca', 3 + (i % 3), '1 27 2 32', i * 13) +
      trace(`M${x - 8} 205V${surface}`, flux * 0.93, '#a7602f91', 2.5, '1 19 1 34', i * 7)
    );
  });
  const pores = repeat(14, (i) => {
    const x = 190 + i * 21;
    return (
      line(`M${x} 331V349`, '#164a62', 9) +
      line(`M${x} 333V352`, '#7ddfea', 5) +
      trace(`M${x} ${surface + 2}V347 Q${x} 355 ${x + 10} 355`, flux, '#eaffffe6', 2.2, '4 24', i * 6)
    );
  });
  const cake =
    cakeHeight > 0
      ? rect(180, surface, 294, cakeHeight, 'url(#@cake)', 'none') +
        rect(180, surface, 294, cakeHeight, 'url(#@grains)', 'none') +
        line(`M180 ${surface}H474`, '#854a22', 2)
      : '';
  const outlet = `M664 383V${collected}`;
  const streamWidth = 3 + (13 * r.rate) / (r.rate + 14);
  const rim = 'M579 383L590 399V497Q590 516 610 516H718Q738 516 738 497V383';
  return `<title>恒压过滤器剖面</title>
 <desc>固体截留在滤布上方，滤液穿过滤饼、滤布和支承板后流入量筒。滤饼高度表示单位面积干固体量的变化，仪表与液位为示意比例。</desc>
 ${[210, 445].map((x) => support(x, 368, 514)).join('')}
 ${shadow(664, 518, 121)}
 ${path('M155 216Q155 142 327 142T499 216V340Q499 403 327 403T155 340Z', 'url(#@steel)', edge, 2)}
 ${path('M172 216Q172 156 327 156T482 216V325H172Z', 'url(#@mix)')}
 ${rect(151, 195, 352, 137, 'url(#@blue)', edge, 4)}
 ${collar(327, 182, 384, 13, 'url(#@band)')}${collar(327, 196, 384, 14, 'url(#@band)')}
 ${collar(327, 309, 387, 20, 'url(#@trim)')}${collar(327, 330, 387, 18, 'url(#@trim)')}
 ${line(feed, edge, 36)}${line(feed, 'url(#@steel)', 33)}
 ${line(feed, '#e6a053', 19)}
 ${trace(feed, speed, '#995627', 4, '1 18 3 21', 9)}
 ${trace(feed, speed, '#ffefae', 2.4, '13 49')}
 ${flange(135, 109, 34)}${collar(248, 136, 62, 11, 'url(#@band)')}${collar(248, 148, 62, 11, 'url(#@band)')}
 ${pressureDial(p.pressure)}
 ${line(drain, edge, 33)}${line(drain, '#99b0be', 30)}
 ${line(drain, '#2388a9', 18)}${line(drain, '#75dbe5', 10)}${rateTrace}
 ${flange(551, 355, 32)}${collar(664, 378, 40, 11)}
 ${path('M178 181H476V350Q476 383 327 383T178 350Z', 'url(#@water)', '#dc8c41', 5)}
 ${rect(180, 180, 294, 142, 'url(#@mix)', 'none')}
 ${trajectories}
 ${cake}
 ${rect(180, 322, 294, 10, 'url(#@cloth)')}
 ${rect(180, 332, 294, 15, 'url(#@band)')}
 ${pores}
 ${trace('M206 360Q322 387 475 355', speed, '#dfffffd4', 2.5, '19 18 4 27')}
 ${line('M467 355H504', '#68d9ec', 12)}
 ${line('M249 185v41m-10 -12l10 12 10 -12M329 185v41m-10 -12l10 12 10 -12M409 185v41m-10 -12l10 12 10 -12', '#90521dc7', 3)}
 ${line('M350 357h64m-10 -8l10 8 -10 8', '#e8ffff', 3)}
 ${[153, 501].map((x) => [188, 203, 319, 338].map((y) => bolt(x, y)).join('')).join('')}
 ${[191, 463].map((x) => bolt(x, 372)).join('')}
 ${path(rim, '#95bbce26', '#648397', 3)}
 ${line(outlet, '#1e8cadd9', streamWidth)}
 ${trace(outlet, 1.7 * speed, '#96ecff', streamWidth * 0.4, '12 17')}
 ${
   r.volume > 0
     ? path(`M594 ${collected}H734V497Q734 512 718 512H610Q594 512 594 497Z`, 'url(#@glass)', 'none') +
       `<ellipse cx="664" cy="${collected}" rx="70" ry="4" fill="#97e7f4" stroke="#2b88aa" stroke-width="1.5"/>`
     : ''
 }
 ${line('M600 401V496', '#ffffffbc', 5)}
 ${repeat(10, (i) => line(`M736 ${397 + i * 11}h-${i % 3 ? 16 : 32}`, rule, i % 3 ? 1.5 : 2.3))}
 ${line('M580 383H642M686 383H740', '#6b8492', 4)}
 <g data-labels>
  ${text(53, 170, '料浆', 'start')}
  ${line('M486 113H535', rule)}${text(549, 120, '压差  ' + fmt(p.pressure) + ' kPa', 'start')}
  ${line(`M203 ${(surface + 322) / 2}L130 260H42`, rule)}${circle(203, (surface + 322) / 2, 3.5, edge)}
  ${text(45, 249, cakeHeight > 0 ? '滤饼' : '未成饼', 'start')}
  ${line('M206 327L123 374H42', rule)}${circle(206, 327, 3.5, edge)}
  ${text(45, 364, '滤布', 'start')}
  ${text(660, 253, '滤液  ' + fmt(r.volume) + ' L')}
  ${text(660, 289, fmt(r.rate) + ' L/min')}
  ${line('M665 301V333', rule)}${circle(665, 333, 3, rule)}
 </g>`;
}

export function createProcessArt(id, p, r) {
  const draw = id === 'filtration' ? filter : id === 'pipe' ? pipeline : null;
  if (!draw) throw new Error('未知的单元操作示意图');
  const prefix = 'flow-art-' + ++serial + '-';
  const element = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  element.setAttribute('viewBox', '0 0 840 600');
  element.setAttribute('width', '100%');
  element.setAttribute('height', '100%');
  element.setAttribute('role', 'img');
  element.style.display = 'block';
  let visible = true,
    paths = [],
    time = 0;
  function frame(t) {
    time = t;
    for (const [path, speed, start] of paths) path.setAttribute('stroke-dashoffset', (start - speed * t).toFixed(2));
  }
  function labels(show) {
    visible = show;
    element.querySelector('[data-labels]').setAttribute('display', show ? 'inline' : 'none');
  }
  function update(nextP, nextR) {
    element.innerHTML = (defs + draw(nextP, nextR)).replaceAll('@', prefix);
    paths = Array.from(element.querySelectorAll('[data-speed]'), (node) => [
      node,
      +node.dataset.speed,
      +node.dataset.offset,
    ]);
    labels(visible);
    frame(time);
  }
  update(p, r);
  return { element, update, frame, labels };
}
