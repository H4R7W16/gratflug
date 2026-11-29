import {cailleBridges} from './caille-bridges.mjs';

const finishes={
  wood:[0xb69b7a,1],stone:[0xd3bd9b,2],stoneLight:[0xe3ceb0,2],stoneDark:[0xaa9e88,2],
  concrete:[0xc7c3b8,3],concreteDark:[0xaba9a1,3],concreteLight:[0xd3cfc3,3],
  iron:[0x515b60,0],silver:[0xaaaeb0,0],steel:[0x657078,0],asphalt:[0x656765,0],paint:[0xd1cfc2,0],
};

// Draw the same convex faces tested by the flight model. Two opaque draw calls;
// joints and planks are surface shading and fade below their screen resolution.
function bridgeMaterial(T){
  const material=new T.MeshBasicMaterial({vertexColors:true});
  material.name='Ponts de la Caille · Stein, Beton und Holz';
  material.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <common>',
      '#include <common>\nattribute vec3 bridgeFinish;\nvarying vec3 vBridgeFinish;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvBridgeFinish=bridgeFinish;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',
      '#include <common>\nvarying vec3 vBridgeFinish;')
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        float family=vBridgeFinish.z;
        if(family>.5){
          vec2 uv=vBridgeFinish.xy;
          vec2 tile=family<1.5?vec2(.245,3.4):(family<2.5?vec2(1.04,.47):vec2(3.2,1.45));
          vec2 cell=uv/tile;
          if(family>1.5 && family<2.5)cell.x+=mod(floor(cell.y),2.)*.48;
          vec2 seam=min(fract(cell),1.-fract(cell));
          vec2 filterWidth=max(fwidth(uv/tile),vec2(.004));
          vec2 line=(1.-smoothstep(vec2(.009),vec2(.023)+filterWidth,seam))*
                    (1.-smoothstep(vec2(.08),vec2(.48),filterWidth));
          float grain=fract(dot(fract(floor(cell)*vec2(.1031,.11369)),vec2(43.7,91.3)));
          float amount=family<1.5?.21:(family<2.5?.19:.11);
          diffuseColor.rgb*=1.-amount*max(line.x,line.y)+(grain-.5)*.047*
                            (1.-smoothstep(.12,.5,max(filterWidth.x,filterWidth.y)));
        }
      `);
  };
  return material;
}
function bridgeGeometry(T,b){
  const positions=[],normals=[],colors=[],finish=[];
  const palette=Object.fromEntries(Object.entries(finishes).map(([tag,[hex,family]])=>[tag,[new T.Color(hex),family]]));
  for(const solid of b.solids){
    const [color,family]=palette[solid.color];
    const uv=solid.vertices.map(([x,y,d])=>{const [s,v]=b.local(x,d);return [s,v,y];});
    for(let f=0;f<solid.faces.length;f++){
      const polygon=solid.faces[f],[nx,ny,nd]=solid.planes[f];
      const facingEnd=Math.abs(nd)>.7,top=Math.abs(ny)>.68;
      // The game bakes sunlight into its vertex colours so the same surfaces read in stereo.
      const light=.62+.17*ny+.52*Math.max(0,-.58*nx+.65*ny+.50*nd);
      for(let j=1;j<polygon.length-1;j++){
        for(const index of [polygon[0],polygon[j+1],polygon[j]]){
          const [x,y,d]=solid.vertices[index],[s,v]=uv[index];
          positions.push(x,y,-d);normals.push(nx,ny,-nd);colors.push(color.r*light,color.g*light,color.b*light);
          finish.push(top?s:facingEnd?v:s,top?v:y,family);
        }
      }
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.setAttribute('bridgeFinish',new T.Float32BufferAttribute(finish,3));
  geometry.computeBoundingSphere();return geometry;
}
export function createCailleBridges(T){
  const group=new T.Group();group.name='Ponts de la Caille';
  const surface=bridgeMaterial(T);
  for(const bridge of cailleBridges){
    const mesh=new T.Mesh(bridgeGeometry(T,bridge),surface);
    mesh.name='Pont '+bridge.name;mesh.userData.bridgeId=bridge.id;
    group.add(mesh);
  }
  return group;
}
