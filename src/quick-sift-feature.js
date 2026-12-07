import {unzlibSync} from 'fflate';

// Generated with numpy.default_rng(20261129).standard_normal((4,14,128), dtype=float32).
// This is the exact vocabulary used by compute-server/match-journal-materials.py.
export function siftVisualWords(descriptors,projectionBytes,{limit=1200,bands=4}={}){
  if(descriptors.length%128||projectionBytes.byteLength!==4*14*128*4)throw Error('SIFT 特征词表不兼容');
  const projections=ArrayBuffer.isView(projectionBytes)?
    new Float32Array(projectionBytes.buffer,projectionBytes.byteOffset,projectionBytes.byteLength/4):
    new Float32Array(projectionBytes);
  const count=Math.min(limit,descriptors.length/128),words=new Set();
  for(let i=0;i<count;i++)for(let band=0;band<bands;band++){
    let word=band*16384;
    for(let bit=0;bit<14;bit++){
      let dot=0,offset=(band*14+bit)*128,base=i*128;
      for(let k=0;k<128;k++)dot+=descriptors[base+k]*projections[offset+k];
      if(dot>0)word+=1<<bit;
    }
    words.add(word);
  }
  return [...words].sort((a,b)=>a-b);
}

export function unpackIndexedSift(feature){
  const count=feature?.count,version=feature?.version;
  if(![3,4].includes(version)||!Number.isInteger(count)||count<0||count>500||
    !Number.isFinite(feature.width)||!Number.isFinite(feature.height)||
    typeof feature.sift!=='string'||feature.sift.length>250000)throw Error('素材 SIFT 索引无效');
  const encoded=Uint8Array.from(atob(feature.sift),char=>char.charCodeAt(0));
  const raw=unzlibSync(encoded),packedWidth=version===3?64:32;
  if(raw.length!==count*(version===3?70:38))throw Error('素材 SIFT 索引长度错误');
  const view=new DataView(raw.buffer,raw.byteOffset,raw.byteLength),points=new Float32Array(count*2),descriptors=new Float32Array(count*128);
  for(let i=0;i<count;i++){
    points[2*i]=view.getUint16(i*4,true)/16;points[2*i+1]=view.getUint16(i*4+2,true)/16;
    for(let k=0;k<packedWidth;k++){
      const value=raw[count*6+i*packedWidth+k];
      if(version===3){descriptors[i*128+2*k]=(value>>4)*16;descriptors[i*128+2*k+1]=(value&15)*16;}
      else for(let j=0;j<4;j++)descriptors[i*128+4*k+j]=[0,16,40,96][(value>>(6-2*j))&3];
    }
  }
  return {width:feature.width,height:feature.height,count,points,descriptors};
}
