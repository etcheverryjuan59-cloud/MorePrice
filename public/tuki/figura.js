
const model=document.getElementById('model');
const blocks=[{s:105,x:0,y:0},{s:64,x:0,y:-120},{s:64,x:0,y:120},{s:64,x:-122,y:0},{s:64,x:122,y:0}];
for(const b of blocks){const c=document.createElement('div');c.className='cube';for(const [k,v] of Object.entries(b)) c.style.setProperty('--'+k,v+'px');for(const f of ['front','back','right','left','top','bottom']){const d=document.createElement('div');d.className='face '+f;c.append(d)}model.append(c)}
for(const [x,y,dir] of [[0,-70,'v'],[0,70,'v'],[-74,0,'h'],[74,0,'h']]){const r=document.createElement('div');r.className='rod '+dir;r.style.setProperty('--x',x+'px');r.style.setProperty('--y',y+'px');model.prepend(r)}
