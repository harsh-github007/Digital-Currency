// Drafting marks stay separate from the data charts and their accessible labels.
const cover = document.querySelector('.opening');
const page = document.body.dataset.page;
const ink = document.createElement('div');
ink.className = 'sketch';
ink.setAttribute('aria-hidden','true');
cover?.append(ink);
const repeat = (n,draw) => Array.from({length:n},(_,i)=>draw(i)).join('');
function plate(drawing) {
  ink.innerHTML = `<svg viewBox="0 0 480 198" fill="none" stroke="#264960" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.6">
    <defs>
      <pattern id="hatch" width="6" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(33)">
        <path d="M1 0 L.6 7" stroke-width="1" stroke="#4e7790"/>
      </pattern>
      <linearGradient id="wash" x2=".85" y2="1"><stop stop-color="white"/><stop offset="1" stop-color="#d6e5ed"/></linearGradient>
      <marker id="tip" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M1 1L9 5L1 9" fill="none" stroke="#315b74" stroke-width="1.5"/></marker>
    </defs>
    <g opacity=".37" stroke-width="1" stroke-dasharray="3 5"><path d="M38 99H446M235 9V184M106 29L365 170M94 174L388 21"/></g>
    <path d="M70 51h10m-5 -5v10m323 96h10m-5 -5v10M164 174h9m-4 -5v10m164 -147h10m-5 -5v10" stroke-width="1" opacity=".65"/>
    <g class="float">${drawing}</g></svg>`;
  ink.querySelectorAll('.trace').forEach(p=>p.setAttribute('pathLength','1'));
}
function label(x,y,caption,arrow) {
  return `<path d="${arrow}" class="trace" marker-end="url(#tip)"/><text x="${x}" y="${y}" text-anchor="middle" stroke="none" fill="#23475d">${caption}</text>`;
}
export function drawAllocation(rows) {
  if (!cover || page !== 'portfolio') return;
  if (!rows.length) { ink.replaceChildren(); return; }
  const ordered=[...rows].sort((a,b)=>b.weight-a.weight);
  const slices=ordered.length<3 ? ordered : [ordered[0],{symbol:'Other',weight:1-ordered[0].weight}];
  const {weight}=slices[0];
  const start=-Math.PI*weight, end=start+2*Math.PI*weight;
  const pt=a=>[235+114*Math.cos(a),90+51*Math.sin(a)].join(' ');
  const wedge=`M235 90 L${pt(start)} A114 51 0 ${weight>.5?1:0} 1 ${pt(end)}Z`;
  const pct=r=>r.weight<.0005?'&lt;0.1%':r.weight>.9995&&r.weight<1?'>99.9%':Math.round(r.weight*1000)/10+'%';
  const sym=r=>r.symbol.replace(/[^a-z0-9.]/gi,'').slice(0,9);
  plate(`<ellipse cx="235" cy="120" rx="122" ry="53" stroke-dasharray="4 6" opacity=".48"/>
    <path d="M121 90 v24 a114 51 0 0 0 228 0 v-24" fill="#dce9f0"/>
    <path d="M121 90 v24 a114 51 0 0 0 228 0 v-24 a114 51 0 0 1 -228 0" fill="url(#hatch)"/>
    <ellipse cx="235" cy="90" rx="114" ry="51" fill="url(#wash)"/>
    ${slices.length>1?`<path d="${wedge}" fill="#55859c"/><g class="lift" transform="translate(5 -9)"><path d="${wedge}" fill="#9fc3d4"/><path d="${wedge}" fill="url(#hatch)" class="trace"/></g>`:'<ellipse cx="235" cy="90" rx="114" ry="51" fill="url(#hatch)"/>'}
    <path d="M116 105 C134 163 334 158 354 101" stroke-width=".8" opacity=".8" class="trace"/>
    ${label(416,55,sym(slices[0])+' '+pct(slices[0]),'M434 63Q410 73 329 81')}
    ${slices[1]?label(65,128,sym(slices[1])+' '+pct(slices[1]),'M48 107Q41 66 153 89'):''}`);
}
const stacks = repeat(4,i=>`<g transform="translate(${i*3} ${i*-19})">
  <path d="M140 129v12a89 31 0 0 0 178 0v-12" fill="url(#hatch)"/>
  <ellipse cx="229" cy="129" rx="89" ry="31" fill="url(#wash)"/>
  <ellipse cx="229" cy="129" rx="80" ry="26" stroke-width=".85"/>
</g>`);
if (page==='coin' || page==='market') plate(stacks+`<path class="trace" d="M219 59l38 5q25 8 -4 11q22 16 -46 5l12 -21m-4 11l39 5m-20 -18l-16 29m30 -28l-16 30" stroke-width="3"/>`+label(393,64,'price','M383 72Q395 102 326 99')+label(81,115,'volume','M61 123Q68 155 137 148'));
if (page==='risk') plate(`<path fill="url(#wash)" class="trace" d="M53 146C171 146 157 40 234 40S305 146 425 146Z"/>
  <path fill="url(#hatch)" d="M53 146Q118 146 157 100V146Z"/>
  <path d="M157 76V166M234 23V166" stroke-dasharray="3 5"/>
  <path class="trace" d="M46 148C170 148 160 43 234 43S307 147 440 148M49 151L444 144"/>`+label(92,63,'loss tail','M78 73Q75 110 127 129')+label(368,68,'mean','M353 73Q323 23 245 36'));
if(page==='method')plate(repeat(3,i=>`<path d="M107 ${112-i*26}l131 -40 122 42 -136 45z" fill="${i===1?'url(#hatch)':'url(#wash)'}"/>`)+`<path class="trace" d="M159 57l52 16m-21 -27l67 21m-41 -30l79 24" stroke-width="3"/>`+label(77,95,'inputs','M61 102Q72 134 151 137')+label(396,53,'metrics','M402 60Q396 81 332 61'));
if(page==='mining')plate(`<path d="M111 65l123 -41 121 43 -124 43Z" fill="url(#wash)"/><path d="M111 65v59l120 47v-61Z" fill="url(#hatch)"/><path d="M231 110v61l124 -50v-54Z" fill="url(#wash)"/>
  ${repeat(2,i=>`<g transform="translate(${264+i*59} ${126-i*23}) skewY(-21)"><circle r="22"/><circle r="18"/><g class="fan">${repeat(6,n=>`<path d="M0 0Q-9 -14 5 -16L1 0" transform="rotate(${60*n})" fill="#2c657b"/>`)}</g></g>`)}
  <path d="M225 39l-42 24 44 2 -9 25 57 -28 -42 -2 20 -19Z" fill="#e1ba6f" class="trace"/>`+label(76,48,'power','M71 58Q55 98 107 103')+label(409,132,'cooling','M405 140Q360 162 346 132'));


// Illustration only. The numerical results appear in the charts below.
if (page === 'research') {
  if (document.querySelector('.manuscript')) {
    plate(repeat(3, i => '<path transform="translate('+(-6*i)+' '+(-5*i)+')" d="M166 49L299 30L324 153L190 174Z" fill="url(#wash)"/>') +
      '<g transform="rotate(-9 235 99)"><path class="trace" d="M189 49h73M189 57h49M189 74h93M189 81h89M189 88h94M189 136h93"/><path d="M192 98v30h86" stroke-width="1"/><path class="trace" d="M195 125l12 -11 9 5 23 -13 12 7 23 -16" stroke-width="2.5"/></g>' +
      label(81,88,'model','M81 96Q93 117 169 84')+label(389,93,'results','M385 100Q369 124 289 110'));
  } else {
    plate('<path class="trace" d="M117 25L116 157L380 155" stroke-width="2"/><path d="M120 149L365 34L365 103L120 154Z" fill="url(#wash)" stroke="none"/><path d="M120 149L365 34M120 154L365 103" stroke-dasharray="4 4"/><path class="trace" d="M120 152L365 69" stroke-width="2.5"/>' +
      [[144,136],[171,128],[189,138],[208,103],[225,110],[252,122],[268,91],[283,106],[306,74],[324,90],[342,61]].map(([x,y])=>'<circle cx="'+x+'" cy="'+y+'" r="3.5" fill="#245677"/>').join('')+
      label(59,56,'sample','M51 66Q55 110 200 104')+label(417,54,'fit','M422 63Q417 87 358 73'));
  }
}
