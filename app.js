const $ = id => document.getElementById(id);
const controls = ['levels','angle','elevation','width','smooth','crease','reduction'];
let triangles = [], filename = '3DBenchy', svgText = '', timer, frame;
const settingsKey = 'stl2svg.settings.v1';
const checkboxSettings = ['contour','outline','contourHidden','outlineHidden','polygon','polygonHidden'];
const hiddenControls=['contourHidden','outlineHidden','polygonHidden'];
function syncAllHidden(){const count=hiddenControls.filter(id=>$(id).checked).length;$('allHidden').checked=count===hiddenControls.length;$('allHidden').indeterminate=count>0&&count<hiddenControls.length}
function saveSettings(){
  const settings={};for(const id of controls)settings[id]=$(id).value;for(const id of checkboxSettings)settings[id]=$(id).checked;
  try{localStorage.setItem(settingsKey,JSON.stringify(settings))}catch(error){console.warn('設定を保存できませんでした',error)}
}
function restoreSettings(){
  try{
    const settings=JSON.parse(localStorage.getItem(settingsKey)||'{}');if(!settings||typeof settings!=='object')return;
    for(const id of controls){const input=$(id),value=Number(settings[id]);if(settings[id]!==undefined && Number.isFinite(value))input.value=Math.max(Number(input.min),Math.min(Number(input.max),value))}
    for(const id of checkboxSettings){const value=settings[id]===undefined && (id==='contourHidden'||id==='outlineHidden') ? settings.hidden : settings[id];if(typeof value==='boolean')$(id).checked=value;}
    $('levels').disabled=$('levelsOut').disabled=!$('contour').checked;
    $('reduction').disabled=$('reductionOut').disabled=!$('polygon').checked;
  }catch(error){console.warn('保存した設定を復元できませんでした',error)}
}

function parseSTL(buffer){let view=new DataView(buffer), arr=[];if(buffer.byteLength>=84){let count=view.getUint32(80,true);if(84+count*50===buffer.byteLength){for(let i=0;i<count;i++){let p=84+i*50+12,t=[];for(let j=0;j<3;j++)t.push([view.getFloat32(p+j*12,true),view.getFloat32(p+j*12+4,true),view.getFloat32(p+j*12+8,true)]);arr.push(t)}return arr}}let text=new TextDecoder().decode(buffer), re=/vertex\s+([-+\d.eE]+)\s+([-+\d.eE]+)\s+([-+\d.eE]+)/g, match, vertices=[];while((match=re.exec(text)))vertices.push([+match[1],+match[2],+match[3]]);for(let i=0;i+2<vertices.length;i+=3)arr.push(vertices.slice(i,i+3));return arr}
// OBJ material, texture and normal records are intentionally ignored.
function parseOBJ(buffer){
  const vertices=[],result=[];
  const text=new TextDecoder().decode(buffer).replace(/\\\r?\n/g,' ');
  for(const raw of text.split(/\r?\n/)){
    const fields=raw.split('#')[0].trim().split(/\s+/),kind=fields.shift();
    if(kind==='v'){
      const point=fields.slice(0,3).map(Number);
      if(point.length!==3||point.some(v=>!Number.isFinite(v)))throw Error('Invalid OBJ vertex');
      vertices.push(point);
    }else if(kind==='f'){
      if(fields.length<3)throw Error('Invalid OBJ face');
      const face=fields.map(field=>{
        const token=field.split('/')[0];
        if(!/^-?\d+$/.test(token))throw Error('Invalid OBJ index');
        const index=Number(token),point=vertices[index<0?vertices.length+index:index-1];
        if(!index||!point)throw Error('Invalid OBJ index');
        return point;
      });
      for(let i=1;i+1<face.length;i++)result.push([face[0],face[i],face[i+1]]);
    }
  }
  return result;
}
function parseModel(buffer,format){return format==='obj'?parseOBJ(buffer):parseSTL(buffer)}
function simplify(points, tolerance) {
  if(tolerance<=0 || points.length<3) return points;
  const keep=new Uint8Array(points.length); keep[0]=keep[points.length-1]=1;
  const stack=[[0,points.length-1]], limit=tolerance*tolerance;
  while(stack.length){const [start,end]=stack.pop(),a=points[start],b=points[end],dx=b[0]-a[0],dy=b[1]-a[1],len=dx*dx+dy*dy;let best=limit,index=-1;
    for(let i=start+1;i<end;i++){let t=len?Math.max(0,Math.min(1,((points[i][0]-a[0])*dx+(points[i][1]-a[1])*dy)/len)):0, x=points[i][0]-a[0]-t*dx,y=points[i][1]-a[1]-t*dy,d=x*x+y*y;if(d>best){best=d;index=i}}
    if(index>=0){keep[index]=1;stack.push([start,index],[index,end])}
  }
  return points.filter((_,i)=>keep[i]);
}
function render(fast=false){if(!triangles.length)return;let levels=fast ? Math.min(+$('levels').value, 20) : +$('levels').value, az=+$('angle').value*Math.PI/180, el=+$('elevation').value*Math.PI/180, stroke=+$('width').value;controls.forEach(id=>$(id+'Out').textContent=$(id).value+(id==='angle'||id==='elevation'||id==='crease'?'°':''));let lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];for(const t of triangles)for(const p of t)for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],p[k]);hi[k]=Math.max(hi[k],p[k])}let center=lo.map((v,k)=>(v+hi[k])/2), height=hi[2]-lo[2];if(!height){$('status').textContent='高さのあるモデルが必要です';return}const project=p=>{let x=p[0]-center[0],y=p[1]-center[1],z=p[2]-center[2],h=x*Math.sin(az)+y*Math.cos(az);return [y*Math.sin(az)-x*Math.cos(az), z*Math.cos(el)-h*Math.sin(el),h*Math.cos(el)+z*Math.sin(el)]};let pts=triangles.map(t=>t.map(project)), minx=Infinity,maxx=-Infinity,miny=Infinity,maxy=-Infinity;for(const t of pts)for(const p of t){minx=Math.min(minx,p[0]);maxx=Math.max(maxx,p[0]);miny=Math.min(miny,p[1]);maxy=Math.max(maxy,p[1])}let scale=825/Math.max(Math.hypot(...lo.map((v,k)=>hi[k]-v)),1e-10), transform=p=>[p[0]*scale+500,500-p[1]*scale,p[2]];pts=pts.map(t=>t.map(transform));
// A small depth buffer removes portions of contour lines hidden by the mesh.
const N=fast ? 150 : 500, pixel=1000/N, depth=new Float32Array(N*N);depth.fill(-Infinity);if(($('contour').checked && $('contourHidden').checked) || $('outline').checked || ($('polygon').checked && $('polygonHidden').checked)){for(const t of pts){let [a,b,c]=t, ax=a[0]/pixel,ay=a[1]/pixel,bx=b[0]/pixel,by=b[1]/pixel,cx=c[0]/pixel,cy=c[1]/pixel, den=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy);if(Math.abs(den)<1e-8)continue;let xmin=Math.max(0,Math.floor(Math.min(ax,bx,cx))),xmax=Math.min(N-1,Math.ceil(Math.max(ax,bx,cx))),ymin=Math.max(0,Math.floor(Math.min(ay,by,cy))),ymax=Math.min(N-1,Math.ceil(Math.max(ay,by,cy)));for(let y=ymin;y<=ymax;y++)for(let x=xmin;x<=xmax;x++){let u=((by-cy)*(x-cx)+(cx-bx)*(y-cy))/den,v=((cy-ay)*(x-cx)+(ax-cx)*(y-cy))/den,w=1-u-v;if(u>=0&&v>=0&&w>=0){let d=u*a[2]+v*b[2]+w*c[2],idx=y*N+x;if(d>depth[idx])depth[idx]=d}}}}
let paths=[], count=0, tolerance=Math.max(hi[0]-lo[0],hi[1]-lo[1],height)*.012;
for(let l=1;$('contour').checked && l<=levels;l++){
  const z=lo[2]+height*l/(levels+1), segments=[];
  for(const t of triangles){
    const cross=[];
    for(let i=0;i<3;i++){const a=t[i],b=t[(i+1)%3];if((a[2]<z&&b[2]>=z)||(b[2]<z&&a[2]>=z)){const f=(z-a[2])/(b[2]-a[2]);cross.push(a.map((v,k)=>v+(b[k]-v)*f))}}
    if(cross.length!==2)continue;
    const a=transform(project(cross[0])),b=transform(project(cross[1])),steps=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/(fast?10:3)));
    let first=null,last=null;
    for(let j=0;j<=steps;j++){
      const f=j/steps,x=a[0]+(b[0]-a[0])*f,y=a[1]+(b[1]-a[1])*f,dep=a[2]+(b[2]-a[2])*f,ix=Math.max(0,Math.min(N-1,Math.round(x/pixel))),iy=Math.max(0,Math.min(N-1,Math.round(y/pixel)));
      const visible=!$('contourHidden').checked||dep>=depth[iy*N+ix]-tolerance;
      if(visible){if(!first)first=[x,y];last=[x,y]}
      else if(first){if(first!==last)segments.push([first,last]);first=last=null}
    }
    if(first && first!==last)segments.push([first,last]);
  }
  // Join endpoints only within this height, stopping at ambiguous junctions.
  const key=p=>p[0].toFixed(3)+','+p[1].toFixed(3), nodes=new Map();
  segments.forEach((segment,i)=>segment.forEach((p,side)=>{const k=key(p);if(!nodes.has(k))nodes.set(k,[]);nodes.get(k).push([i,side])}));
  const used=new Uint8Array(segments.length);
  function trace(index,side){
    const points=[segments[index][side]], startKey=key(points[0]); let closed=false;
    while(!used[index]){
      used[index]=1;const end=segments[index][1-side];points.push(end);const k=key(end);
      if(k===startKey){closed=true;break}
      const links=nodes.get(k);if(!links||links.length!==2)break;
      const next=links.find(([i])=>!used[i]);if(!next)break;[index,side]=next;
    }
    let simplified=simplify(points,+$('smooth').value);
    if(closed && simplified.length<4) simplified=points;
    if(simplified.length<2)return;
    let d='M'+simplified[0][0].toFixed(1)+' '+simplified[0][1].toFixed(1);
    for(let i=1;i<simplified.length;i++)d+='L'+simplified[i][0].toFixed(1)+' '+simplified[i][1].toFixed(1);
    if(closed)d+='Z';paths.push(d);count++;
  }
  segments.forEach((segment,i)=>{if(!used[i]){const a=nodes.get(key(segment[0])),b=nodes.get(key(segment[1]));if(a.length!==2)trace(i,0);else if(b.length!==2)trace(i,1)}});
  segments.forEach((_,i)=>{if(!used[i])trace(i,0)});
}
// Trace the projected mesh coverage into closed vector boundaries.
if ($('outline').checked) {
  const edges = new Map();
  const filled = (x,y) => x>=0 && x<N && y>=0 && y<N && depth[y*N+x]!==-Infinity;
  const add = (x1,y1,x2,y2) => { const key=x1+','+y1; if (!edges.has(key)) edges.set(key, []); edges.get(key).push([x2,y2]); };
  for(let y=0;y<N;y++) for(let x=0;x<N;x++) if(filled(x,y)) {
    if(!filled(x,y-1)) add(x,y,x+1,y);
    if(!filled(x+1,y)) add(x+1,y,x+1,y+1);
    if(!filled(x,y+1)) add(x+1,y+1,x,y+1);
    if(!filled(x-1,y)) add(x,y+1,x,y);
  }
  // Mesh silhouette edges also capture visible occlusion boundaries inside the outer silhouette.
  const meshEdges = new Map();
  const vertexKey = p => p.join(',');
  for (let i=0;i<triangles.length;i++) {
    const t=triangles[i], q=pts[i];
    const u=t[1].map((v,k)=>v-t[0][k]), v=t[2].map((v,k)=>v-t[0][k]);
    const normal=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]], length=Math.hypot(...normal);
    if(length) for(let k=0;k<3;k++) normal[k]/=length;
    const facing=(q[1][0]-q[0][0])*(q[2][1]-q[0][1])-(q[1][1]-q[0][1])*(q[2][0]-q[0][0]);
    for(let j=0;j<3;j++) {
      const k=(j+1)%3, a=vertexKey(t[j]), b=vertexKey(t[k]), key=a<b?a+'|'+b:b+'|'+a;
      let edge=meshEdges.get(key);
      if(!edge){edge={a:q[j],b:q[k],positive:false,negative:false,faces:0,normals:[]};meshEdges.set(key,edge)}
      edge.faces++; if(length)edge.normals.push(normal); if(facing>1e-9)edge.positive=true; if(facing< -1e-9)edge.negative=true;
    }
  }
  for(const edge of meshEdges.values()) {
    let sharp=false;
    for(let i=0;i<edge.normals.length && !sharp;i++) for(let j=i+1;j<edge.normals.length;j++) {
      const a=edge.normals[i],b=edge.normals[j];
      // Detect gentler creases while ignoring coplanar triangles with inconsistent winding.
      if(Math.abs(a[0]*b[0]+a[1]*b[1]+a[2]*b[2]) <= Math.cos(+$('crease').value*Math.PI/180) + 1e-7) {sharp=true;break}
    }
    if(edge.faces>1 && !(edge.positive && edge.negative) && !sharp) continue;
    const a=edge.a,b=edge.b,steps=Math.max  (1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/(fast?10:3)));
    let active=false,d='',last;
    const point=f=>[a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f];
    for(let j=0;j<steps;j++){
      const f=(j+.5)/steps,[x,y]=point(f),dep=a[2]+(b[2]-a[2])*f;
      const ix=Math.max(0,Math.min(N-1,Math.round(x/pixel))),iy=Math.max(0,Math.min(N-1,Math.round(y/pixel)));
      // At raster cell boundaries, a neighboring sample may belong to the edge's own face.
      let visible=false,covered=false;
      for(let dy=-1;dy<=1&&!visible;dy++)for(let dx=-1;dx<=1;dx++){
        const nx=ix+dx,ny=iy+dy;if(nx<0||ny<0||nx>=N||ny>=N)continue;
        const sample=depth[ny*N+nx];if(sample!==-Infinity){covered=true;if(dep>=sample-tolerance){visible=true;break}} 
      }
      if(!$('outlineHidden').checked || visible || !covered){if(!active){const p=point(j/steps);d+='M'+p[0].toFixed(1)+' '+p[1].toFixed(1)}last=point((j+1)/steps);active=true}
      else if(active){d+='L'+last[0].toFixed(1)+' '+last[1].toFixed(1);active=false}
    }
    if(active)d+='L'+last[0].toFixed(1)+' '+last[1].toFixed(1);
    if(d) paths.push(d);
  }
  while(edges.size) {
    let start=edges.keys().next().value, current=start, points=[start.split(',').map(Number)];
    do {
      const nexts=edges.get(current); if(!nexts || !nexts.length) break;
      const next=nexts.pop(); if(!nexts.length) edges.delete(current);
      points.push(next); current=next.join(',');
    } while(current!==start);
    if(points.length<3) continue;
    // Simplify the traced boundary in SVG coordinates.
    points=simplify(points, +$('smooth').value/pixel);
    let d='M'+(points[0][0]*pixel)+' '+(points[0][1]*pixel);
    for(let i=1;i<points.length-1;i++) {
      const a=points[i-1],b=points[i],c=points[i+1];
      if((b[0]-a[0])*(c[1]-b[1]) !== (b[1]-a[1])*(c[0]-b[0])) d+='L'+(b[0]*pixel)+' '+(b[1]*pixel);
    }
    const last=points[points.length-1]; d+='L'+(last[0]*pixel)+' '+(last[1]*pixel); if(current===start) d+='Z';
    paths.push(d);
  }
}
// Collapse nearby vertices before drawing each unique polygon edge.
if ($('polygon').checked) {
  const reduction=+$('reduction').value, divisions=Math.max(8,Math.round(120-reduction*1.12));
  const cell=Math.max(...lo.map((v,k)=>hi[k]-v))/divisions;
  const vertices=new Map(), edges=new Set();
  const vertex=p=>{
    const key=reduction===0?p.join(','):p.map((v,k)=>Math.round((v-lo[k])/cell)).join(',');
    if(!vertices.has(key))vertices.set(key,{key,point:transform(project(p))});
    return vertices.get(key);
  };
  for(const triangle of triangles){
    const v=triangle.map(vertex);if(v[0]===v[1]||v[1]===v[2]||v[2]===v[0])continue;
    for(let i=0;i<3;i++){
      const a=v[i],b=v[(i+1)%3],key=a.key<b.key?a.key+'|'+b.key:b.key+'|'+a.key;
      if(edges.has(key))continue;edges.add(key);
      const start=a.point,end=b.point,steps=Math.max(1,Math.ceil(Math.hypot(end[0]-start[0],end[1]-start[1])/3));
      let active=false,last=null,d='';
      for(let j=0;j<steps;j++){
        const f=(j+.5)/steps,x=start[0]+(end[0]-start[0])*f,y=start[1]+(end[1]-start[1])*f,z=start[2]+(end[2]-start[2])*f;
        const ix=Math.max(0,Math.min(N-1,Math.round(x/pixel))),iy=Math.max(0,Math.min(N-1,Math.round(y/pixel)));
        const visible=!$('polygonHidden').checked || z>=depth[iy*N+ix]-tolerance;
        const point=f=>[start[0]+(end[0]-start[0])*f,start[1]+(end[1]-start[1])*f];
        if(visible){if(!active){const p=point(j/steps);d+='M'+p[0].toFixed(1)+' '+p[1].toFixed(1)}last=point((j+1)/steps);active=true}
        else if(active){d+='L'+last[0].toFixed(1)+' '+last[1].toFixed(1);active=false}
      }
      if(active)d+='L'+last[0].toFixed(1)+' '+last[1].toFixed(1);if(d)paths.push(d);
    }
  }
}
svgText=`<svg xmlns="http://www.w3.org/2000/svg" width="500" height="500" viewBox="0 0 1000 1000"><g fill="none" stroke="#222620" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round">${paths.map(d=>`<path d="${d}"/>`).join('')}</g></svg>`;$('preview').innerHTML=svgText;$('status').textContent=fast?'プレビュー中':'準備完了';$('download').disabled=fast;$('copy').disabled=fast}
let worker, revision=0, busy=false, pending=null, preview;
function makeRenderWorker(){
  const source=`let triangles=[],svgText='';const controls=['levels','angle','elevation','width','smooth','crease','reduction'];let elements={};const $=id=>elements[id]||(elements[id]={});${parseSTL.toString()}
${parseOBJ.toString()}
${parseModel.toString()}
${simplify.toString()}
${render.toString()}
onmessage=e=>{const m=e.data;if(m.type==='model'){triangles=parseModel(m.buffer,m.format);postMessage({type:'ready'});return}if(m.type==='render'){elements={};for(const [id,value] of Object.entries(m.values))elements[id]={value,checked:value};try{render(false);postMessage({type:'result',id:m.id,svg:svgText,status:$('status').textContent})}catch(error){postMessage({type:'error',id:m.id,message:String(error)})}}}`;
  const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));const instance=new Worker(url);URL.revokeObjectURL(url);return instance;
}
function createWorker(){
  if(worker)worker.terminate();busy=false;pending=null;worker=makeRenderWorker();
  worker.onmessage=e=>{const m=e.data;if(m.type==='ready'){dispatch();return}busy=false;if(m.id===revision){$('render-indicator').hidden=true;if(m.type==='result'&&m.svg){svgText=m.svg;$('preview').innerHTML=svgText;$('preview').appendChild(preview.canvas);preview.hide();$('status').textContent=m.status||'準備完了';$('download').disabled=false;$('copy').disabled=false}else{$('status').textContent=m.status||m.message||'描画できませんでした';$('render-indicator').hidden=false}}dispatch()};
  worker.onerror=()=>{$('render-indicator').hidden=false;$('status').textContent='描画処理でエラーが発生しました';busy=false};
}
function dispatch(){if(!worker||busy||!pending)return;busy=true;const task=pending;pending=null;worker.postMessage(task)}
function schedule(fast=false){
  syncAllHidden();saveSettings();clearTimeout(timer);revision++;const id=revision;
  controls.forEach(name=>$(name+'Out').value=$(name).value);$('status').textContent=fast?'プレビュー中':'計算中…';$('render-indicator').hidden=fast;$('download').disabled=true;$('copy').disabled=true;
  if(frame)cancelAnimationFrame(frame);
  frame=requestAnimationFrame(()=>{frame=null;if(preview)preview.show(+$('angle').value,+$('elevation').value,$('outlineHidden').checked,+$('crease').value)});
  if(fast){pending=null;return}
  const values={};for(const name of controls)values[name]=$(name).value;for(const name of checkboxSettings)values[name]=$(name).checked;
  timer=setTimeout(()=>{pending={type:'render',id,values};dispatch()},30);
}
// Create an uncompressed ZIP with UTF-8 filenames, without a runtime dependency.
function createZip(files){
  const encoder=new TextEncoder(),chunks=[],central=[];let offset=0;
  const table=new Uint32Array(256);for(let i=0;i<256;i++){let c=i;for(let j=0;j<8;j++)c=(c&1)?0xedb88320^(c>>>1):c>>>1;table[i]=c>>>0}
  function header(size){const bytes=new Uint8Array(size);return [bytes,new DataView(bytes.buffer)]}
  for(const file of files){const name=encoder.encode(file.name),data=encoder.encode(file.text);let crc=0xffffffff;for(const byte of data)crc=table[(crc^byte)&255]^(crc>>>8);crc=(crc^0xffffffff)>>>0;
    const [local,lv]=header(30);lv.setUint32(0,0x04034b50,true);lv.setUint16(4,20,true);lv.setUint16(6,0x800,true);lv.setUint16(12,33,true);lv.setUint32(14,crc,true);lv.setUint32(18,data.length,true);lv.setUint32(22,data.length,true);lv.setUint16(26,name.length,true);chunks.push(local,name,data);
    const [entry,ev]=header(46);ev.setUint32(0,0x02014b50,true);ev.setUint16(4,20,true);ev.setUint16(6,20,true);ev.setUint16(8,0x800,true);ev.setUint16(14,33,true);ev.setUint32(16,crc,true);ev.setUint32(20,data.length,true);ev.setUint32(24,data.length,true);ev.setUint16(28,name.length,true);ev.setUint32(42,offset,true);central.push(entry,name);offset+=local.length+name.length+data.length;
  }
  const centralSize=central.reduce((sum,item)=>sum+item.length,0),[end,v]=header(22);v.setUint32(0,0x06054b50,true);v.setUint16(8,files.length,true);v.setUint16(10,files.length,true);v.setUint32(12,centralSize,true);v.setUint32(16,offset,true);return new Blob([...chunks,...central,end],{type:'application/zip'});
}
let batchWorker=null;
function cancelBatch(){
  if(!batchWorker)return;batchWorker.terminate();batchWorker=null;$('batchExport').disabled=false;$('batchCancel').hidden=true;$('batchStatus').textContent='バッチ出力をキャンセルしました';
}
function setupBatch(){
  const param=$('batchParam'),start=$('batchStart'),end=$('batchEnd');
  function setLimits(reset){const control=$(param.value);for(const input of [start,end]){input.min=control.min;input.max=control.max;input.step=control.step||'1'}if(reset){start.value=param.value==='angle'?-90:control.min;end.value=param.value==='angle'?90:control.max}}
  const batchIds=['batchParam','batchStart','batchEnd','batchCount','batchColumns','batchGap','batchMode'],batchKey='stl2svg.batch.v1';
  function saveBatch(){try{const settings={};for(const id of batchIds)settings[id]=$(id).value;localStorage.setItem(batchKey,JSON.stringify(settings))}catch(error){console.warn('バッチ設定を保存できませんでした',error)}}
  try{const saved=JSON.parse(localStorage.getItem(batchKey)||'{}');for(const id of batchIds)if(typeof saved[id]==='string')$(id).value=saved[id]}catch(error){console.warn('バッチ設定を復元できませんでした',error)}
  if(!controls.includes(param.value))param.value='angle';
  param.addEventListener('change',()=>{setLimits(true);saveBatch()});for(const id of batchIds.slice(1))$(id).addEventListener('change',saveBatch);const setMode=()=>{$('batchColumns').disabled=$('batchGap').disabled=$('batchMode').value==='sequence'};$('batchMode').addEventListener('change',setMode);setMode();setLimits(false);
  $('batchCancel').addEventListener('click',cancelBatch);
  $('batchExport').addEventListener('click',()=>{
    if(!modelBuffer||batchWorker)return;
    const control=$(param.value),min=+control.min,max=+control.max,step=+(control.step||1),first=start.valueAsNumber,last=end.valueAsNumber,count=$('batchCount').valueAsNumber,cols=$('batchColumns').valueAsNumber,gap=$('batchGap').valueAsNumber;
    if(!Number.isFinite(first)||!Number.isFinite(last)||first<min||first>max||last<min||last>max||!Number.isInteger(count)||count<1||count>36||!Number.isInteger(cols)||cols<1||cols>36||!Number.isInteger(gap)||gap<0||gap>500){$('batchStatus').textContent='入力値を確認してください。枚数・列数は1〜36、余白は0〜500です。';return}
    const values={};for(const id of controls)values[id]=$(id).value;for(const id of checkboxSettings)values[id]=$(id).checked;
    const name=filename,mode=$('batchMode').value,parameter=param.value,columns=Math.min(cols,count),rows=Math.ceil(count/columns),parts=[],width=columns*500+(columns-1)*gap,height=rows*500+(rows-1)*gap;
    let i=0;batchWorker=makeRenderWorker();const task=batchWorker;$('batchExport').disabled=true;$('batchCancel').hidden=false;$('batchStatus').textContent=`準備中… 0 / ${count}`;
    const next=()=>{const v=count===1?first:first+(last-first)*i/(count-1);values[parameter]=String(Math.max(min,Math.min(max,+(min+Math.round((v-min)/step)*step).toFixed(8))));task.postMessage({type:'render',id:i,values})};
    task.onmessage=e=>{if(task!==batchWorker)return;const m=e.data;if(m.type==='ready'){next();return}if(m.type==='error'||!m.svg){$('batchStatus').textContent='バッチの描画に失敗しました。';task.terminate();batchWorker=null;$('batchExport').disabled=false;$('batchCancel').hidden=true;return}
      const doc=new DOMParser().parseFromString(m.svg,'image/svg+xml'),root=doc.documentElement;if(root.localName!=='svg'||doc.querySelector('parsererror')){$('batchStatus').textContent='SVGの生成に失敗しました。';task.terminate();batchWorker=null;$('batchExport').disabled=false;$('batchCancel').hidden=true;return}
      if(mode==='combined'){root.setAttribute('x',String((i%columns)*(500+gap)));root.setAttribute('y',String(Math.floor(i/columns)*(500+gap)))}parts.push(new XMLSerializer().serializeToString(root));i++;$('batchStatus').textContent=`生成中… ${i} / ${count}`;
      if(i<count){next();return}const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${parts.join('')}</svg>`;const digits=Math.max(3,String(count).length),blob=mode==='sequence'?createZip(parts.map((text,index)=>({name:name+'-'+String(index+1).padStart(digits,'0')+'.svg',text}))):new Blob([svg],{type:'image/svg+xml'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name+(mode==='sequence'?'-sequence.zip':'-batch.svg');a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);task.terminate();batchWorker=null;$('batchExport').disabled=false;$('batchCancel').hidden=true;$('batchStatus').textContent=mode==='sequence'?`${count}枚の連番SVGを作成しました。`:`${count}枚を並べたSVGを作成しました。`;
    };
    task.onerror=()=>{if(task!==batchWorker)return;task.terminate();batchWorker=null;$('batchExport').disabled=false;$('batchCancel').hidden=true;$('batchStatus').textContent='バッチの描画に失敗しました。'};
    const copy=modelBuffer.slice(0);task.postMessage({type:'model',format:modelFormat,buffer:copy},[copy]);
  });
}
let modelBuffer,modelFormat='stl';
function setModel(buffer,parsed,format='stl'){modelFormat=format;cancelBatch();modelBuffer=buffer.slice(0);triangles=parsed;preview.setModel(triangles,+$('levels').value);createWorker();worker.postMessage({type:'model',format,buffer},[buffer]);schedule()}
async function load(file){if(!file)return;try{let data=await file.arrayBuffer(), format=file.name.toLowerCase().endsWith('.obj')?'obj':'stl', parsed=parseModel(data,format);if(!parsed.length||parsed.some(t=>t.some(p=>p.some(v=>!Number.isFinite(v)))))throw Error('モデルを読み取れません');filename=file.name.replace(/\.(stl|obj)$/i,'');$('modelName').textContent=file.name;$('fileinfo').textContent=file.name+' · '+parsed.length.toLocaleString()+' triangles';setModel(data,parsed,format)}catch(e){$('status').textContent='読み込みエラー';alert('STL / OBJファイルを読み込めませんでした。ファイルの形式を確認してください。')}}
$('file').addEventListener('change',e=>load(e.target.files[0]));let drop=$('drop');['dragenter','dragover'].forEach(ev=>drop.addEventListener(ev,e=>{e.preventDefault();drop.classList.add('over')}));['dragleave','drop'].forEach(ev=>drop.addEventListener(ev,e=>{e.preventDefault();drop.classList.remove('over')}));drop.addEventListener('drop',e=>load(e.dataTransfer.files[0]));controls.forEach(id=>{const range=$(id),number=$(id+'Out');range.addEventListener('input',()=>schedule());number.addEventListener('change',()=>{const value=number.valueAsNumber;if(Number.isFinite(value)){range.value=Math.max(+range.min,Math.min(+range.max,value));schedule()}else number.value=range.value});number.addEventListener('keydown',e=>{if(e.key==='Enter')number.blur()})});$('allHidden').addEventListener('change',()=>{for(const id of hiddenControls)$(id).checked=$('allHidden').checked;schedule()});$('contourHidden').addEventListener('change',()=>schedule());$('outlineHidden').addEventListener('change',()=>schedule());$('polygonHidden').addEventListener('change',()=>schedule());$('polygon').addEventListener('change',()=>{ $('reduction').disabled=$('reductionOut').disabled=!$('polygon').checked; schedule() });$('contour').addEventListener('change',()=>{ $('levels').disabled=$('levelsOut').disabled=!$('contour').checked; schedule() });$('outline').addEventListener('change',()=>schedule());document.querySelectorAll('[data-angle]').forEach(button=>button.addEventListener('click',()=>{$('angle').value=button.dataset.angle;$('elevation').value=button.dataset.elevation;schedule()}));$('copy').addEventListener('click',async()=>{if(!svgText)return;try{await navigator.clipboard.writeText(svgText);$('export-message').textContent='SVGをクリップボードにコピーしました'}catch(e){$('export-message').textContent='コピーできませんでした。ダウンロードをご利用ください'}});setupBatch();$('reset').addEventListener('click',()=>{$('angle').value=-35;$('elevation').value=20;schedule()});$('download').addEventListener('click',()=>{if(!svgText)return;let url=URL.createObjectURL(new Blob([svgText],{type:'image/svg+xml'})),a=document.createElement('a');a.href=url;a.download=filename+'-contours.svg';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)});let drag=null;$('preview').addEventListener('pointerdown',e=>{drag={x:e.clientX,y:e.clientY,a:+$('angle').value,e:+$('elevation').value};$('preview').setPointerCapture(e.pointerId)});$('preview').addEventListener('pointermove',e=>{if(!drag)return;const angle=drag.a+(e.clientX-drag.x)*.5;$('angle').value=((angle+180)%360+360)%360-180;$('elevation').value=Math.max(-90,Math.min(90,drag.e+(e.clientY-drag.y)*.4));schedule(true)});function endDrag(){if(!drag)return;drag=null;schedule()}$('preview').addEventListener('pointerup',endDrag);$('preview').addEventListener('pointercancel',endDrag);restoreSettings();const defaultBytes=Uint8Array.from(atob(DEFAULT_STL_BASE64),c=>c.charCodeAt(0));preview=new InteractivePreview($('preview'));const initial=parseSTL(defaultBytes.buffer);$('fileinfo').textContent='3DBenchy · '+initial.length.toLocaleString()+' triangles';setModel(defaultBytes.buffer,initial);
