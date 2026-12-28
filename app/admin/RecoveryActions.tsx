'use client'
import Swal from 'sweetalert2'
import {getBrowserSupabaseClient} from '@/lib/supabase/browser'
import {recoveryUrl} from '@/lib/staff/recovery'

export async function forgotPassword(email:string){
  const client=getBrowserSupabaseClient()
  if(!client) return Swal.fire('ระบบยังไม่พร้อมใช้งาน')
  const result=await Swal.fire({
    title:'ลืมรหัสผ่าน',input:'email',inputLabel:'อีเมลที่ใช้เข้าสู่ระบบเจ้าหน้าที่',
    inputValue:email.trim(),showCancelButton:true,cancelButtonText:'ยกเลิก',
    validationMessage:'กรุณากรอกอีเมลให้ถูกต้อง',confirmButtonText:'ส่งลิงก์ตั้งรหัสใหม่',
    confirmButtonColor:'#176b68',showLoaderOnConfirm:true,allowOutsideClick:()=>!Swal.isLoading(),
    preConfirm:async (value:string)=>{
      try{
        const {error}=await client.auth.resetPasswordForEmail(value.trim(),{redirectTo:recoveryUrl})
        if(error)throw error
        return true
      }catch{ Swal.showValidationMessage('ขอส่งลิงก์ไม่ได้ โปรดรอสักครู่แล้วลองใหม่'); return false }
    }
  })
  if(result.isConfirmed) await Swal.fire({icon:'info',title:'ตรวจสอบอีเมล',text:'หากอีเมลนี้ลงทะเบียนไว้ ให้เปิดลิงก์ล่าสุดในกล่องจดหมายหรือจดหมายขยะ อย่าส่งต่อลิงก์ให้ผู้อื่น',confirmButtonText:'รับทราบ'})
}

export async function confirmRecovery(email:string,send:()=>Promise<unknown>){
  const result=await Swal.fire({
    title:'ส่งลิงก์ตั้งรหัสผ่านใหม่?',text:'ส่งไปยัง '+email+' เพื่อให้เจ้าของบัญชีตั้งรหัสผ่านเอง',
    confirmButtonText:'ยืนยันส่งลิงก์',cancelButtonText:'ยกเลิก',showCancelButton:true,focusCancel:true,
    confirmButtonColor:'#176b68',showLoaderOnConfirm:true,allowOutsideClick:()=>!Swal.isLoading(),
    preConfirm:async()=>{
      try{await send();return true}
      catch{Swal.showValidationMessage('ยังยืนยันการส่งไม่ได้ ตรวจบัญชีและประวัติการส่งก่อนลองใหม่');return false}
    }
  })
  if(result.isConfirmed) await Swal.fire({icon:'success',title:'รับคำขอแล้ว',text:'แจ้งเจ้าหน้าที่ให้ตรวจกล่องจดหมายและจดหมายขยะ',confirmButtonText:'ตกลง'})
}
