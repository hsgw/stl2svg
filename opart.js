/* Orthographic depth relief, independent of the contour exporter. */
function generateOpArt(mesh,o){
 const W=o.w,H=o.h,m=o.margin+o.stroke/2,nx=401,ny=Math.max(2,Math.round(nx*H/W)),dx=W/(nx-1),dy=H/(ny-1);
 if(W<=2*m||H<=2*m||o.spacing<=o.stroke)throw Error('用紙・余白を確認し、線間隔を線幅より大きくしてください');
 const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
 for(const t of mesh)for(const p of t)for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],p[k]);hi[k]=Math.max(hi[k],p[k])}
 const c=lo.map((v,k)=>(v+hi[k])/2),a=o.az*Math.PI/180,e=o.el*Math.PI/180,r=o.roll*Math.PI/180;
 let pts=mesh.map(t=>t.map(p=>{const [x,y,z]=p.map((v,k)=>v-c[k]),h=x*Math.sin(a)+y*Math.cos(a),u=y*Math.sin(a)-x*Math.cos(a),v=z*Math.cos(e)-h*Math.sin(e);return [u*Math.cos(r)-v*Math.sin(r),u*Math.sin(r)+v*Math.cos(r),h*Math.cos(e)+z*Math.sin(e)]}));
 let bx=0,by=0,z0=Infinity,z1=-Infinity;for(const t of pts)for(const p of t){bx=Math.max(bx,Math.abs(p[0]));by=Math.max(by,Math.abs(p[1]));z0=Math.min(z0,p[2]);z1=Math.max(z1,p[2])}
 const s=Math.min((W-2*m)*.8/Math.max(2*bx,1e-9),(H-2*m)*.8/Math.max(2*by,1e-9))*o.scale;
 const depth=new Float64Array(nx*ny);depth.fill(-Infinity);
 for(const t of pts){const [a,b,c]=t.map(p=>[(W/2+o.x+p[0]*s)/dx,(H/2+o.y-p[1]*s)/dy,p[2]]),den=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1]);if(Math.abs(den)<1e-12)continue;
 for(let y=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1])));y<=Math.min(ny-1,Math.ceil(Math.max(a[1],b[1],c[1])));y++)for(let x=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0])));x<=Math.min(nx-1,Math.ceil(Math.max(a[0],b[0],c[0])));x++){const u=((b[1]-c[1])*(x-c[0])+(c[0]-b[0])*(y-c[1]))/den,v=((c[1]-a[1])*(x-c[0])+(a[0]-c[0])*(y-c[1]))/den;if(u>=0&&v>=0&&u+v<=1){const i=y*nx+x;depth[i]=Math.max(depth[i],u*a[2]+v*b[2]+(1-u-v)*c[2])}}}
 let map=Float64Array.from(depth,d=>{if(!Number.isFinite(d))return 0;const h=z1-z0<1e-9?1:(d-z0)/(z1-z0);return o.invert?1-h:h});
 for(let pass=0;pass<o.smooth;pass++){const out=new Float64Array(map.length);for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){let sum=0;for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++)sum+=map[Math.max(0,Math.min(ny-1,y+j))*nx+Math.max(0,Math.min(nx-1,x+i))];out[y*nx+x]=sum/9}map=out}
 const sample=(x,y)=>{const fx=x/dx,fy=y/dy,ix=Math.min(nx-2,Math.floor(fx)),iy=Math.min(ny-2,Math.floor(fy)),u=fx-ix,v=fy-iy;return (1-v)*((1-u)*map[iy*nx+ix]+u*map[iy*nx+ix+1])+v*((1-u)*map[(iy+1)*nx+ix]+u*map[(iy+1)*nx+ix+1])};
 const rows=[];for(let y=m;y<=H-m;y+=o.spacing){const row=[];for(let x=m;x<W-m;x+=dx)row.push([x,y,sample(x,y)*Math.min(1,(y-m)/Math.max(o.spacing,3),(H-m-y)/Math.max(o.spacing,3))]);row.push([W-m,y,sample(W-m,y)*Math.min(1,(y-m)/Math.max(o.spacing,3),(H-m-y)/Math.max(o.spacing,3))]);rows.push(row)}
 let amp=o.amplitude;for(let j=0;j<rows.length;j++)for(let i=0;i<rows[j].length;i++){const [,y,h]=rows[j][i];if(h>0)amp=Math.min(amp,(y-m)/h);if(j&&h>rows[j-1][i][2])amp=Math.min(amp,(o.spacing-o.stroke-.02)/(h-rows[j-1][i][2]))}amp=Math.max(0,amp);
 // Taper at the paper boundary so the first line does not force all displacement to zero.
 return {map,nx,ny,amplitude:amp,svg:`<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W*72/25.4} ${H*72/25.4}"><g fill="none" stroke="black" stroke-width="${o.stroke*72/25.4}" stroke-linejoin="round" stroke-linecap="round">${rows.map(row=>'<path d="'+row.map(([x,y,h],i)=>(i?'L':'M')+(x*72/25.4).toFixed(4)+' '+((y-amp*h)*72/25.4).toFixed(4)).join(' ')+'"/>').join('')}</g></svg>`};
}
if(typeof module!=='undefined')module.exports={generateOpArt};

