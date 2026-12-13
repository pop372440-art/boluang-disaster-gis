'use client'
import {useEffect,useRef,useState} from 'react'
import {jobs,type LocalJob} from './storage'

// Only explicit submission may turn a draft into a queued report.
export function useDraft(uid:string,changed:boolean,revision:string,photos:File[],snapshot:()=>LocalJob,show:(items:LocalJob[])=>void){
 const [status,setStatus]=useState('')
 const timer=useRef<number|undefined>(undefined)
 const pending=useRef(Promise.resolve())
 const generation=useRef(0)
 const dirty=useRef(false)
 const latest=useRef(snapshot)
 latest.current=snapshot
 function cancel(){
  clearTimeout(timer.current)
  generation.current++
  dirty.current=false
  setStatus('')
 }
 async function flush(){
  clearTimeout(timer.current)
  const token=++generation.current
  dirty.current=true
  try{
   const item=latest.current()
   const write=pending.current.then(()=>jobs(item.uid,item))
   pending.current=write.then(()=>{},()=>{})
   const items=await write
   if(token===generation.current){
    dirty.current=false
    show(items)
    setStatus('เก็บร่างในเครื่องแล้ว')
   }
  }catch(error){
   if(token===generation.current)setStatus('เก็บร่างไม่ได้ · อย่าเพิ่งปิดหน้า')
   throw error
  }
 }
 useEffect(()=>{
  if(!changed||!uid){cancel();return}
  generation.current++
  dirty.current=true
  setStatus('กำลังเก็บร่าง…')
  const run=()=>{if(dirty.current)void flush().catch(()=>{})}
  timer.current=window.setTimeout(run,350)
  const hide=()=>{if(document.visibilityState==='hidden')run()}
  const warn=(e:BeforeUnloadEvent)=>{if(dirty.current){e.preventDefault();e.returnValue=true}}
  window.addEventListener('beforeunload',warn)
  document.addEventListener('visibilitychange',hide)
  window.addEventListener('pagehide',run)
  return ()=>{
   clearTimeout(timer.current)
   window.removeEventListener('beforeunload',warn)
   document.removeEventListener('visibilitychange',hide)
   window.removeEventListener('pagehide',run)
  }
 },[uid,changed,revision,photos])
 return {status,flush,cancel,pending,dirty}
}
