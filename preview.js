// GPU preview used while changing the view; export remains based on the full mesh.
class InteractivePreview {
  constructor(container){
    this.container=container;this.canvas=document.createElement('canvas');this.canvas.className='interactive-preview';
    this.gl=this.canvas.getContext('webgl',{antialias:true});if(!this.gl)return;
    const gl=this.gl,compile=(type,source)=>{const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s};
    const program=gl.createProgram();
    gl.attachShader(program,compile(gl.VERTEX_SHADER,`attribute vec3 p; attribute vec3 n1; attribute vec3 n2; uniform vec3 center; uniform float scale, az, el, bias, edgeMode, crease; varying float showEdge; void main(){vec3 v=p-center; float h=v.x*sin(az)+v.y*cos(az); float x=v.y*sin(az)-v.x*cos(az); float y=v.z*cos(el)-h*sin(el); float d=h*cos(el)+v.z*sin(el); gl_Position=vec4(x*scale,y*scale,-d*scale*0.5+bias,1.0); vec3 view=vec3(sin(az)*cos(el),cos(az)*cos(el),sin(el)); bool boundary=length(n2)<0.5; bool silhouette=dot(n1,view)*dot(n2,view)<=0.0; bool sharp=abs(dot(n1,n2))<=crease; showEdge=(edgeMode<0.5||boundary||silhouette||sharp)?1.0:0.0;}`));
    gl.attachShader(program,compile(gl.FRAGMENT_SHADER,'precision mediump float; uniform vec4 color; varying float showEdge; void main(){if(showEdge<0.5)discard; gl_FragColor=color;}'));
    gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));gl.useProgram(program);this.program=program;this.attr=gl.getAttribLocation(program,'p');this.normal1=gl.getAttribLocation(program,'n1');this.normal2=gl.getAttribLocation(program,'n2');this.uniform={};for(const n of ['center','scale','az','el','bias','color','edgeMode','crease'])this.uniform[n]=gl.getUniformLocation(program,n);this.mesh=gl.createBuffer();this.edges=gl.createBuffer();container.appendChild(this.canvas);
  }
  setModel(triangles){
    if(!this.gl)return;const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity],vertices=new Float32Array(triangles.length*9),edges=new Map();let i=0;
    for(const t of triangles){
      for(const p of t)for(let k=0;k<3;k++){vertices[i++]=p[k];lo[k]=Math.min(lo[k],p[k]);hi[k]=Math.max(hi[k],p[k])}
      const u=t[1].map((v,k)=>v-t[0][k]),v=t[2].map((v,k)=>v-t[0][k]);let n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],len=Math.hypot(...n);if(!len)continue;n=n.map(x=>x/len);
      for(let j=0;j<3;j++){const a=t[j],b=t[(j+1)%3],ak=a.join(','),bk=b.join(','),key=ak<bk?ak+'|'+bk:bk+'|'+ak;const edge=edges.get(key);if(edge){if(!edge.n2)edge.n2=n}else edges.set(key,{a,b,n1:n,n2:null})}
    }
    this.center=lo.map((v,k)=>(v+hi[k])/2);this.scale=1.65/Math.max(Math.hypot(...lo.map((v,k)=>hi[k]-v)),1e-10);const gl=this.gl;gl.bindBuffer(gl.ARRAY_BUFFER,this.mesh);gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);this.meshCount=vertices.length/3;
    const data=new Float32Array(edges.size*18);i=0;for(const edge of edges.values())for(const p of [edge.a,edge.b])for(const value of [...p,...edge.n1,...(edge.n2||[0,0,0])])data[i++]=value;gl.bindBuffer(gl.ARRAY_BUFFER,this.edges);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);this.edgeCount=edges.size*2;
  }

  show(angle,elevation,hidden,crease=30){
    const gl=this.gl;if(!gl||!this.meshCount)return false;this.canvas.style.display='block';const size=Math.max(1,Math.min(1200,Math.round(Math.min(this.container.clientWidth,this.container.clientHeight)*devicePixelRatio)));if(this.canvas.width!==size||this.canvas.height!==size)this.canvas.width=this.canvas.height=size;
    gl.viewport(0,0,size,size);gl.clearColor(1,1,1,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(this.program);gl.uniform3fv(this.uniform.center,this.center);gl.uniform1f(this.uniform.scale,this.scale);gl.uniform1f(this.uniform.az,angle*Math.PI/180);gl.uniform1f(this.uniform.el,elevation*Math.PI/180);gl.uniform1f(this.uniform.crease,Math.cos(crease*Math.PI/180)+1e-7);gl.enableVertexAttribArray(this.attr);
    if(hidden){gl.enable(gl.DEPTH_TEST);gl.colorMask(false,false,false,false);gl.disableVertexAttribArray(this.normal1);gl.disableVertexAttribArray(this.normal2);gl.bindBuffer(gl.ARRAY_BUFFER,this.mesh);gl.vertexAttribPointer(this.attr,3,gl.FLOAT,false,0,0);gl.uniform1f(this.uniform.edgeMode,0);gl.uniform1f(this.uniform.bias,0);gl.drawArrays(gl.TRIANGLES,0,this.meshCount);gl.colorMask(true,true,true,true)}else gl.disable(gl.DEPTH_TEST);
    gl.bindBuffer(gl.ARRAY_BUFFER,this.edges);gl.enableVertexAttribArray(this.normal1);gl.enableVertexAttribArray(this.normal2);gl.vertexAttribPointer(this.attr,3,gl.FLOAT,false,36,0);gl.vertexAttribPointer(this.normal1,3,gl.FLOAT,false,36,12);gl.vertexAttribPointer(this.normal2,3,gl.FLOAT,false,36,24);gl.uniform1f(this.uniform.edgeMode,1);gl.uniform1f(this.uniform.bias,-0.001);gl.uniform4f(this.uniform.color,.13,.15,.12,1);gl.drawArrays(gl.LINES,0,this.edgeCount);return true;
  }
  hide(){if(this.canvas)this.canvas.style.display='none'}
}
