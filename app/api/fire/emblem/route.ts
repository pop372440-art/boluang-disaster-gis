import sharp from 'sharp'
export async function GET(){
 const token=process.env.LINE_CHANNEL_ACCESS_TOKEN
 try{
  const info=await fetch('https://api.line.me/v2/bot/info',{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(4000),next:{revalidate:86400}})
  const {pictureUrl}=await info.json()
  const url=new URL(pictureUrl)
  if(url.protocol!=='https:'||!/(^|\.)(line-scdn.net|line.me|line-apps.com)$/.test(url.hostname))throw Error()
  const res=await fetch(url,{signal:AbortSignal.timeout(4500),redirect:'error'})
  if(!res.ok)throw Error()
  const seal=await sharp(Buffer.from(await res.arrayBuffer())).resize(936,936,{fit:'contain',background:'white'}).png().toBuffer()
  const frame=Buffer.from('<svg width="1080" height="1080" xmlns="http://www.w3.org/2000/svg"><circle cx="540" cy="540" r="532" fill="none" stroke="#17324D" stroke-width="45"/><circle cx="540" cy="540" r="493" fill="none" stroke="#D4AF61" stroke-width="16"/></svg>')
  const png=await sharp({create:{width:1080,height:1080,channels:3,background:'#ffffff'}}).composite([{input:seal},{input:frame}]).png().toBuffer()
  return new Response(new Uint8Array(png),{headers:{'Content-Type':'image/png','Cache-Control':'public,max-age=86400'}})
 }catch{return new Response(null,{status:503})}
}
