'use client'
import {useEffect,useRef,useState,type FormEvent} from 'react'
import {createClient,type SupabaseClient} from '@supabase/supabase-js'

export default function ResetPassword(){
  const client=useRef<SupabaseClient|null>(null)
  const started=useRef(false)
  const [state,setState]=useState<'checking'|'invalid'|'ready'|'done'>('checking')
  const [account,setAccount]=useState('')
  const [message,setMessage]=useState('')
  const [busy,setBusy]=useState(false)
  useEffect(()=>{
    if(started.current)return
    started.current=true
    const params=new URLSearchParams(location.hash.slice(1))
    history.replaceState(history.state,'',location.pathname)
    const access_token=params.get('access_token'),refresh_token=params.get('refresh_token')
    const url=process.env.NEXT_PUBLIC_SUPABASE_URL
    const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY??process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    if(!url||!key||params.get('type')!=='recovery'||!access_token||!refresh_token||params.has('error')){
      setState('invalid');return
    }
    const authClient=createClient(url,key,{auth:{storageKey:'gis-recovery-only',persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}})
    void (async()=>{
      const verified=await authClient.auth.getUser(access_token)
      if(verified.error||!verified.data.user.email)throw Error()
      const {data,error}=await authClient.auth.setSession({access_token,refresh_token})
      if(error||data.user?.id!==verified.data.user.id)throw Error()
      client.current=authClient
      setAccount(verified.data.user.email)
      setState('ready')
    })().catch(()=>setState('invalid'))
  },[])
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    const current=client.current
    if(!current||busy)return
    const form=new FormData(e.currentTarget)
    const password=String(form.get('password')||'')
    if(password!==form.get('confirm'))return setMessage('รหัสผ่านทั้งสองช่องไม่ตรงกัน')
    if(password.trim().length<12)return setMessage('กรุณาใช้รหัสผ่านอย่างน้อย 12 ตัวอักษร')
    setBusy(true);setMessage('')
    try{
      const {error}=await current.auth.updateUser({password})
      if(error){
        if(error.status===401||error.status===403){setState('invalid');return}
        setMessage('เปลี่ยนรหัสไม่ได้ โปรดใช้รหัสใหม่ที่ต่างจากเดิมและเดายาก หรือขอลิงก์ใหม่')
        return
      }
      client.current=null
      setState('done')
      await current.auth.signOut({scope:'local'}).catch(()=>{})
    }catch{setMessage('ตรวจสอบการเชื่อมต่อแล้วลองใหม่')}finally{setBusy(false)}
  }
  return <main className="grid min-h-dvh place-items-center bg-slate-50 px-4 py-10">
    <section className="w-full max-w-md space-y-5 rounded-2xl border border-slate-200 bg-white p-6 text-slate-800">
      <p className="text-sm text-teal-800">บ่อหลวง GIS · เจ้าหน้าที่เทศบาล</p>
      <h1 className="text-2xl font-semibold">ตั้งรหัสผ่านใหม่</h1>
      <div role="status">{state==='checking'?'กำลังตรวจสอบลิงก์…':state==='invalid'?'ลิงก์ไม่ถูกต้องหรือหมดอายุ กรุณากลับไปเลือก “ลืมรหัสผ่าน” และเปิดลิงก์ล่าสุดจากอีเมล':state==='done'?'เปลี่ยนรหัสผ่านเรียบร้อยแล้ว กรุณาเข้าสู่ระบบด้วยรหัสใหม่':account}</div>
      {state==='ready'&&<form method="post" onSubmit={submit} className="space-y-4">
        <p className="text-sm text-slate-600">ตรวจอีเมลข้างต้นว่าเป็นบัญชีของคุณ ใช้รหัสใหม่อย่างน้อย 12 ตัวอักษร</p>
        {['password','confirm'].map((name,i)=><label key={name} className="block">{i?'ยืนยันรหัสผ่านใหม่':'รหัสผ่านใหม่'}<input required type="password" name={name} autoComplete="new-password" minLength={12} className="mt-1 w-full rounded-lg border border-slate-300 p-3"/></label>)}
        {message&&<p role="alert" className="text-sm text-red-800">{message}</p>}
        <button disabled={busy} className="w-full rounded-lg bg-teal-800 p-3 text-white disabled:opacity-50">{busy?'กำลังบันทึก…':'บันทึกรหัสผ่านใหม่'}</button>
      </form>}
      <a className="inline-block py-2 text-teal-800 underline" href="/admin">กลับไปหน้าเข้าสู่ระบบ</a>
    </section>
  </main>
}
