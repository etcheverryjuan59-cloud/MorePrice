// Ilustraciones originales para el catálogo de prueba. Sin solicitudes de red.
(() => {
  'use strict';
  const cache = new Map();
  const shapes = ['pet','water','can','beer','bottle','wine','juice','highball','goblet','spritz'];
  const hex = (value,fallback) => {
    const raw = String(value || '').trim().replace(/^#/,'');
    if (/^[a-f\d]{6}$/i.test(raw)) return '#'+raw;
    if (/^[a-f\d]{3}$/i.test(raw)) return '#'+raw.split('').map(c=>c+c).join('');
    return fallback;
  };
  const channels = color => [1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
  const mix = (from,to,t) => {
    const target = channels(to);
    return '#'+channels(from).map((v,i)=>Math.round(v+(target[i]-v)*t).toString(16).padStart(2,'0')).join('');
  };
  const light = (color,t) => mix(color,'#ffffff',t);
  const dark = (color,t) => mix(color,'#030711',t);
  function ink(color) {
    const [r,g,b] = channels(color).map(x=>x<=10?x/3294.6:((x/255+.055)/1.055)**2.4);
    return .2126*r+.7152*g+.0722*b>.38 ? '#091926' : '#ffffff';
  }
  const clean = value => Array.from(String(value || '').replace(/[\x00-\x1f\uD800-\uDFFF]/gu,' ').replace(/\s+/g,' ').trim()).slice(0,80).join('');
  const escape = value => value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const repeat = (n,fn) => Array.from({length:n},(_,i)=>fn(i)).join('');
  const path = (d,fill,attrs='') => `<path d="${d}" fill="${fill}" ${attrs}/>`;
  const stroke = (d,color,width=1,alpha=1) => path(d,'none',`stroke="${color}" stroke-width="${width}" opacity="${alpha}" stroke-linecap="round"`);
  const oval = (x,y,a,b,color,opacity=1) => `<ellipse cx="${x}" cy="${y}" rx="${a}" ry="${b}" fill="${color}" opacity="${opacity}"/>`;
  const rect = (x,y,w,h,r,color) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${color}"/>`;
  const paint = id => `url(#${id})`;
  function gradient(id,stops,direction='') {
    const tag = direction==='radial' ? 'radialGradient' : 'linearGradient';
    const attributes = direction==='vertical'?'x2="0" y2="1"':'';
    return `<${tag} id="${id}" ${attributes}>`+stops.map(([at,color,a=1])=>
      `<stop offset="${at}%" stop-color="${color}" stop-opacity="${a}"/>`
    ).join('')+`</${tag}>`;
  }
  function defs({color,liquid,tint}) {
    const white = '#fff';
    const silver = '#cdd7dd';
    return `<defs>`+
      gradient('scene',[[0,dark(tint,.09)],[41,dark(tint,.56)],[100,dark(tint,.93)]],'radial')+
      gradient('glow',[[0,light(tint,.5),.8],[48,tint,.48],[100,tint,0]],'radial')+
      gradient('shade',[[0,'#000',.88],[60,'#000',.48],[100,'#000',0]],'radial')+
      gradient('floor',[[0,white,.1],[48,white,.02],[100,'#000',.24]],'vertical')+
      gradient('glass',[[0,'#000',.93],[5,white,.32],[10,'#000',.2],[16,white,.41],[24,white,.08],[49,white,0],[73,'#000',.23],[85,'#000',.58],[94,white,.21],[100,'#000',.68]])+
      gradient('metal',[[0,'#3d454b'],[9,silver],[16,white],[33,'#989fa6'],[49,'#f8fbff'],[73,'#656d76'],[91,silver],[100,'#444f59']])+
      gradient('label',[[0,dark(color,.62)],[9,dark(color,.1)],[24,light(color,.19)],[44,color],[74,dark(color,.16)],[91,dark(color,.52)],[100,color]])+
      gradient('drink',[[0,light(liquid,.18)],[32,liquid],[88,dark(liquid,.15)],[100,light(liquid,.27)]],'vertical')+
      gradient('ice',[[0,white,.9],[38,'#e5f9ff',.21],[72,white,.32],[100,white,.76]],'vertical')+
      `<pattern id="dew" width="42" height="59" patternUnits="userSpaceOnUse">`+
      [[3,9,1.6],[29,16,2.8],[20,23,.8],[5,52,2.2],[26,42,1.4],[11,29,1],[38,32,.9],[16,3,.7]].map(([x,y,r])=>
        oval(x,y+.7,r,r*1.15,'#000',.22)+oval(x,y,r,r*1.1,paint('ice'),.48)+oval(x-r*.15,y-r*.45,r*.42,r*.27,white,.85)
      ).join('')+`</pattern></defs>`;
  }
  // La estimación mantiene la leyenda dentro de su columna sin medir el DOM.
  const width = value => Array.from(value).reduce((n,c)=>
    n+(/[ ilI.,'·]/.test(c)?.33:/[MWmÁÓÑA-Z]/.test(c)?.76:.58),0);
  function text(value,x,y,size,max,fill,style='',anchor='middle') {
    if(!value)return '';
    const length = Math.min(max, Math.ceil(width(value)*size));
    return `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" text-anchor="${anchor}" textLength="${length}" lengthAdjust="spacingAndGlyphs" ${style}>${escape(value)}</text>`;
  }
  function split(label,max) {
    if(width(label)<=max||!label.includes(' '))return [label];
    const words = label.split(' ');
    let result, diff=Infinity;
    for(let i=1;i<words.length;i++){
      const left=words.slice(0,i).join(' '), right=words.slice(i).join(' ');
      const d=Math.abs(width(left)-width(right));
      if(d<diff){result=[left,right];diff=d;}
    }
    return result;
  }
  function lettering(p) {
    const serif = /coca.cola|schweppes|garzón|walker|corona|patricia|zillertal|pilsen/i.test(p.brand)||p.shape==='wine';
    const italic = /coca.cola|sprite|ad[eé]s|vitale|powerade/i.test(p.brand);
    return `font-family="${serif?'Georgia,serif':'Arial,sans-serif'}" font-weight="${serif?700:900}" font-style="${italic?'italic':'normal'}"`;
  }
  function legend(p) {
    const title=split(p.brand,5.9), rows=p.variant?split(p.variant,8.3):[];
    const leading=title.length===2?45:51;
    const height=leading*title.length+rows.length*34+(p.size?63:0);
    let y=Math.round((320-height)/2)+leading-5;
    let result='';
    for(const line of title){
      result+=text(line,200,y,leading,253,'#fff',lettering(p),'start');
      y+=leading;
    }
    y-=leading-39;
    for(const line of rows){
      result+=text(line,201,y,32,257,light(p.tint,.84),'font-weight="500"','start');
      y+=34;
    }
    if(p.size){
      const w=Math.max(112,Math.min(252,Math.round(width(p.size)*29)+32));
      result+=rect(201,y-13,w,44,22,light(p.tint,.8));
      result+=text(p.size,201+w/2,y+19,29,w-20,dark(p.tint,.76),'font-weight="700"');
    }
    return result;
  }
  function scene(p) {
    const w=p.compact?320:480, x=p.compact?160:105;
    return rect(0,0,w,320,0,dark(p.tint,.92))+
      oval(x,218,337,303,paint('scene'))+
      oval(x-15,243,221,97,paint('glow'))+
      rect(0,262,w,58,0,paint('floor'))+
      oval(x+14,293,101,16,paint('shade'))+oval(x,293,62,8,paint('shade'));
  }
  function badge(p,y,w,h,style='band') {
    const paper=style==='paper';
    const fill=paper?'#f7efd7':paint('label');
    const foreground=paper?dark(p.color,.58):ink(p.color);
    const accent=paper?'#ac8542':foreground;
    const shape=style==='crest'?oval(0,y,w*.5,h*.52,fill):rect(-w/2,y-h/2,w,h,paper?5:0,fill);
    const lines=split(p.brand,5.6);
    const fontSize=Math.round(Math.min(w*.29,h/(lines.length+1.42)));
    const brand=lines.map((line,i)=>text(line,0,y+fontSize*(i*.9-(lines.length-1)*.45+.15),fontSize,w*.85,foreground,lettering(p))).join('');
    const variety=text(p.variant.toUpperCase(),0,y+h*.29,Math.round(h*.125),w*.76,foreground,'font-weight="700"');
    return shape+stroke(`M${-w*.28} ${y-h*.36}h${w*.56}`,accent,1.6,.82)+brand+variety;
  }
  function lid(y,w,h,fill){
    return rect(-w/2,y,w,h,4,fill)+
      repeat(Math.floor(w/3),i=>stroke(`M${-w/2+2+i*3} ${y+3}v${h-6}`,'#fff',.85,.29))+
      oval(0,y,w/2,2,fill)+stroke(`M${-w/2+2} ${y+1}h${w-4}`,'#fff',1.6,.44);
  }
  function shell(d,inside,extra=''){
    return `<clipPath id="outline">${path(d,'#000')}</clipPath>`+
      `<g clip-path="url(#outline)">${inside}${path(d,paint('glass'))}${extra}${path(d,paint('dew'),'opacity=".76"')}</g>`+
      stroke(d,'#fafafa',1.2,.58);
  }
  function cylinder(p) {
    const d='M-50 28Q-52 39 -58 44Q-61 47 -61 58V268Q-61 275 -54 283L-50 289H50L54 283Q61 275 61 268V58Q61 47 58 44Q52 39 50 28Z';
    const interior=path(d,paint('label'))+
      path('M-65 198Q-10 268 68 189V220Q-12 290 -65 214Z',light(p.color,.92),'opacity=".76"')+
      stroke('M-65 226Q0 293 66 229',light(p.color,.82),2.5)+
      oval(0,122,53,53,ink(p.color),.09)+
      badge(p,136,122,104)+text(p.size,0,271,13,64,ink(p.color),'font-weight="700"');
    const rim=paint('metal');
    const body=shell(d,interior,stroke('M-46 49V261','#fff',4,.27)+stroke('M-53 54V264','#fff',1.6,.45));
    return body+rect(-53,24,106,7,4,rim)+oval(0,24,52,3.8,rim)+oval(0,24,45,2.4,'#5a6471')+
      oval(-7,23,13,1.7,'#eee')+rect(-51,285,102,7,3,rim)+stroke('M-47 287H46','#fff',1.2,.77);
  }
  const profiles={
    pet:{
      d:'M-19 44L-20 57C-22 73 -51 82 -53 116V172C-52 200 -42 208 -44 229Q-56 259 -49 280Q-46 298 -29 290Q-18 295 -9 289Q3 297 13 289Q23 295 32 289Q49 295 51 275Q55 253 44 229C42 208 52 200 53 172V116C51 82 22 73 20 57L19 44Z',
      y:145,w:107,h:72,neck:39,lid:44
    },
    water:{
      d:'M-18 43L-19 57C-22 76 -50 78 -51 105V270Q-52 294 -31 291Q-12 296 0 289Q15 296 31 291Q52 294 51 270V105C50 78 22 76 19 57L18 43Z',
      y:154,w:103,h:65,neck:39,lid:43
    },
    beer:{
      d:'M-19 27V55L-22 77C-26 121 -44 110 -46 151V272Q-46 292 -34 292H34Q46 292 46 272V151C44 110 26 121 22 77L19 55V27Z',
      y:196,w:87,h:94,neck:27,lid:43
    },
    bottle:{
      d:'M-17 48L-18 88Q-19 100 -36 104Q-55 109 -57 132V274Q-57 292 -41 292H41Q57 292 57 274V132Q55 109 36 104Q19 100 18 88L17 48Z',
      y:196,w:94,h:106,neck:48,lid:39
    },
    wine:{
      d:'M-15 43L-16 103C-16 123 -42 114 -43 153V282Q-43 292 -33 292H33Q43 292 43 282V153C42 114 16 123 16 103L15 43Z',
      y:206,w:79,h:95,neck:43,lid:34
    },
  };
  function bottle(p){
    const {shape,color,liquid}=p, {d,neck,y,w,h,lid:cap}=profiles[shape];
    const water=shape==='water', plastic=water||shape==='pet', beer=shape==='beer';
    const tint=beer && /heineken|stella|zillertal/i.test(p.brand)?'#174829':beer && !/corona/i.test(p.brand)?'#572309':shape==='wine'?'#182617':'#f3fcff';
    const level=neck+(plastic?24:40);
    let inside=path(d,tint,`opacity="${plastic?.45:.66}"`)+
      rect(-60,level,120,229-level+54,0,paint('drink'))+
      oval(0,level,plastic?28:20,2.5,light(liquid,.45))+
      oval(0,281,54,9,dark(liquid,.38),.64);
    if(plastic){
      if(water){
        inside+=repeat(9,i=>{
          const pos=i<3?85+i*13:196+(i-3)*14;
          return stroke(`M-52 ${pos}q52 10 104 0`,'#fff',4,.56)+stroke(`M-52 ${pos+3}q52 10 104 0`,'#286690',2,.48);
        });
      }else{
        inside+=repeat(7,i=>stroke(`M${-48+i*16} 185q${7-i*2} 28 ${4-i} 65`,'#fff',3,.13));
      }
      inside+=repeat(5,i=>oval(-39+i*19.5,277,9,19,paint('glass'),.73));
    }
    if(beer)inside+=path('M-25 50Q0 42 25 50L24 85L0 99L-24 85Z',paint('label'))+
      oval(0,68,14,14,'#fff3bf')+text(Array.from(p.brand)[0],0,75,21,17,dark(color,.66),lettering(p));
    if(!plastic&&!beer)inside+=rect(-21,0,42,79,1,paint('label'))+rect(-21,73,42,4,0,'#e6c276');
    if(beer)inside+=oval(0,y,45,54,'#dfc574');
    const face=badge(p,y,w,h,plastic?'band':beer?'crest':'paper');
    inside+=shape==='bottle'&&/walker/i.test(p.brand)?`<g transform="rotate(-12 0 196)">${face}</g>`:face;
    const trim=plastic?
      stroke('M-45 107Q-42 90 -30 83M-38 226L-43 253','#fff',4,.55)+
      stroke('M38 99Q46 105 46 126','#fff',2,.32):
      stroke(beer?'M-15 41C-12 105 -36 108 -36 144':'M-12 78V95M-32 119Q-42 128 -42 145','#fff',4,.56)+
      stroke('M-28 284H21','#f6e5b1',3,.51);
    const ring=plastic?rect(-25,neck+9,50,5,3,paint('metal')):beer?rect(-22,neck+3,44,4,2,paint('label')):'';
    const capHeight=plastic?21:beer?9:26;
    const factor=plastic?(/(?:[12][,.]\d+|[12])\s*l\b/i.test(p.size)?1.12:.88):1;
    return `<g transform="scale(${factor} 1)">${shell(d,inside,trim)}${ring}${lid(neck-capHeight+2,cap,capHeight,paint('label'))}</g>`;
  }
  function juice(p){
    const face=ink(p.color);
    return path('M-57 71L-34 31H37L66 60L37 71Z',light(p.color,.31))+
      path('M37 31L66 60V279L37 292V71Z',dark(p.color,.48))+
      path('M37 31L66 60L37 71Z',dark(p.color,.22))+
      rect(-57,70,94,222,2,paint('label'))+
      rect(-34,25,71,9,1,dark(p.color,.18))+
      `<g transform="translate(-1 34) rotate(-6)">${lid(0,39,16,paint('metal'))}</g>`+
      `<g transform="translate(-10 0)">${badge(p,138,94,92)}${citrus(2,221,39,p)}${text(p.size,0,278,15,74,face,'font-weight="700"')}</g>`+
      stroke('M-55 71H36V288M36 71L65 60','#fff',2.5,.36)+
      repeat(10,i=>stroke(`M42 ${140+i*5}l18 -7`,'#fff',1.5,.5))+
      rect(43,222,17,43,0,'#fff')+repeat(6,i=>rect(45+i*2.3,225,1,37,0,'#000'));
  }
  function citrus(x,y,r,p){
    const name=(p.brand+' '+p.variant).toLowerCase();
    const pink=/pomelo|frutilla|rosa|frut[oa]s ro|sandía/.test(name);
    const lime=/lima|mojito|caipi|cuba libre|verde/.test(name);
    const lemon=/lim[óo]n|gin|t[oó]nic|cola/.test(name);
    const rind=lime?'#6c9f15':pink?'#ffad38':lemon?'#f8c11f':'#f47d12';
    const fruit=pink?'#fb6457':lime?'#c9de5c':lemon?'#ffde4c':'#ff961a';
    return `<g transform="translate(${x} ${y}) rotate(23) scale(${r/32})">`+
      oval(0,1,32,32,dark(rind,.32))+oval(0,0,32,32,rind)+oval(0,0,29,29,'#fffad4')+
      repeat(10,i=>path('M0 3L7.7 25Q0 28 -7.7 25Z',i%2?fruit:light(fruit,.18),`transform="rotate(${i*36})"`))+
      oval(0,0,28,28,paint('dew'),.42)+'</g>';
  }
  function ice(x,y,rotation){
    return `<g transform="translate(${x} ${y}) rotate(${rotation})">`+
      path('M-17 -19H16Q21 -18 21 -11V13Q21 20 13 20H-15Q-21 20 -21 12V-13Q-21 -18 -17 -19Z',paint('ice'),'stroke="#fff" stroke-opacity=".5" stroke-width="1.4"')+
      path('M-19 -16L-12 -10H12L19 -16Z','#fff','opacity=".55"')+
      path('M-17 -13L-12 -8V15L-18 17Z','#fff','opacity=".62"')+
      stroke('M-11 12H10L14 5','#fff',2,.55)+'</g>';
  }
  function cocktail(p){
    const high=p.shape==='highball', rounded=p.shape==='goblet';
    const bowl=rounded?'M-59 62C-73 98 -95 156 -51 187Q0 218 51 187C95 156 73 98 59 62Z':
      'M-65 62Q-71 177 -16 191Q0 199 16 191Q71 177 65 62Z';
    const d=high?'M-61 64L-51 277Q-49 291 0 291Q49 291 51 277L61 64Z':bowl;
    const glass=high?'':oval(0,285,53,8,paint('ice'))+
      path('M-13 188Q-4 207 -4 223V265Q-6 277 -39 284Q0 290 39 284Q6 277 4 265V223Q4 207 13 188Z',paint('ice'),'stroke="#fff" stroke-width="1"')+
      stroke('M-2 200V272','#fff',1.8,.97);
    const items=rect(-78,80,156,high?191:117,3,paint('drink'))+
      oval(0,80,69,10,light(p.liquid,.45),.87)+
      repeat(high?7:4,i=>ice(i%2?23:-23,91+i*24,28+i*73))+
      ice(3,73,16)+ice(-31,80,-21)+
      repeat(20,i=>oval(44*Math.cos(i*2.7),94+(23*i)%(high?161:78),1+i%3*.6,1+i%3*.6,'#fff',.64));
    const width=high?61:rounded?59:65;
    const mint=/mojito|gin|menta|limonada|caipi/i.test(p.name+' '+p.brand);
    const garnish=mint?path('M-15 76Q-46 33 -1 14Q14 58 -15 76Z','#5ca817')+
      path('M-13 72Q-16 37 24 38Q23 64 -13 72Z','#91c839')+
      stroke('M-15 69L-6 30M-11 67L15 44','#e4eb8d',1.4,.88):'';
    return glass+stroke('M-24 89L-61 17','#222e32',8)+stroke('M-25 88L-62 18','#a8b4b7',1.5)+garnish+
      oval(0,63,width,9,paint('ice'),.48)+
      shell(d,items,stroke(high?'M-50 82L-42 256M49 79L46 142':'M-52 76Q-65 137 -43 166M51 80Q60 120 53 139','#fff',4,.64))+
      oval(0,63,width,9,'none').replace('/>',' stroke="#fff" stroke-width="2.7"/>')+
      citrus(42,58,36,p);
  }

  function illustrate(p){
    const w=p.compact?320:480;
    const art=p.shape==='can'?cylinder(p):p.shape==='juice'?juice(p):profiles[p.shape]?bottle(p):cocktail(p);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="320" viewBox="0 0 ${w} 320" font-family="Arial,sans-serif">
      <title>${escape(p.name||[p.brand,p.variant,p.size].join(' '))}</title>
      ${defs(p)}${scene(p)}
      <g transform="translate(${p.compact?160:105} 0)">${art}</g>
      ${p.compact?'':legend(p)}
    </svg>`;
  }
  globalThis.tukiDrinkArt = function tukiDrinkArt(product){
    const data=product||{};
    const shape=shapes.includes(data.shape)?data.shape:'pet';
    const color=hex(data.color,'#047648');
    const liquid=hex(data.liquid,shape==='water'?'#bceefe':dark(color,.45));
    const tint=Math.max(...channels(color))<70?light(color,.17):color;
    const name=clean(data.name);
    const p={name,brand:clean(data.brand)||name||'Tuki',variant:clean(data.variant),size:clean(data.size),
      shape,color,liquid,tint,compact:!!data.compact};
    const key=JSON.stringify(p);
    if(cache.has(key))return cache.get(key);
    const svg=illustrate(p).replace(/>\s+</g,'><');
    const uri='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg).replaceAll("'",'%27');
    if(cache.size>=256)cache.delete(cache.keys().next().value);
    cache.set(key,uri);
    return uri;
  };
})();
