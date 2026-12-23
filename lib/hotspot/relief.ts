import sharp from 'sharp'

// Sample Terrarium RGB elevation in Web Mercator onto the same north-up grid as the pins.
const scale=2**11*256
const u=(lon:number)=>(lon+180)/360*scale-.5
const v=(lat:number)=>(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*scale/2-.5
export async function relief(west:number,north:number,width:number,height:number,k:number){
 const tiles=new Map<string,Buffer>()
 const tasks:Promise<void>[]=[]
 for(let tx=Math.floor((u(west)-2)/256);tx<=Math.floor((u(west+width/k/.95)+2)/256);tx++){
  for(let ty=Math.floor((v(north)-2)/256);ty<=Math.floor((v(north-height/k)+2)/256);ty++){
   const key=tx+'/'+ty
   tasks.push((async()=>{
    const res=await fetch('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/11/'+key+'.png',{next:{revalidate:2592000},signal:AbortSignal.timeout(5200)})
    if(!res.ok)throw Error('DEM unavailable')
    const {data,info}=await sharp(Buffer.from(await res.arrayBuffer())).removeAlpha().raw().toBuffer({resolveWithObject:true})
    if(info.width!==256||info.height!==256||info.channels!==3)throw Error('Invalid DEM')
    tiles.set(key,data)
   })())
  }
 }
 await Promise.all(tasks)
 function z(x:number,y:number){
  const b=tiles.get((x>>8)+'/'+(y>>8))!
  const j=((y&255)*256+(x&255))*3
  return b[j]*256+b[j+1]+b[j+2]/256-32768
 }
 const stride=width+2
 const heights=new Float32Array(stride*(height+2))
 for(let y=-1;y<=height;y++){
  const py=v(north-y/k),iy=Math.floor(py),fy=py-iy
  for(let x=-1;x<=width;x++){
   const px=u(west+x/k/.95),ix=Math.floor(px),fx=px-ix
   heights[(y+1)*stride+x+1]=(1-fy)*((1-fx)*z(ix,iy)+fx*z(ix+1,iy))+fy*((1-fx)*z(ix,iy+1)+fx*z(ix+1,iy+1))
  }
 }
 const pixels=Buffer.alloc(width*height*3)
 const palette=[[19,83,53],[32,113,56],[99,143,65],[179,164,97],[224,202,153],[246,235,208]]
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const i=(y+1)*stride+x+1
  const dx=(heights[i+1]-heights[i-1])*k/95000
  const dy=(heights[i+stride]-heights[i-stride])*k/95000
  const light=.47+.81*(.57*dx+.57*dy+.59)/Math.hypot(1,dx,dy)
  const t=Math.min(4.999,Math.max(0,(heights[i]-480)/265)),j=Math.floor(t)
  for(let c=0;c<3;c++)pixels[(y*width+x)*3+c]=Math.min(255,Math.round(light*(palette[j][c]*(1-t+j)+palette[j+1][c]*(t-j))))
 }
 return sharp(pixels,{raw:{width,height,channels:3}}).png().toBuffer()
}
