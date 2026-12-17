import {zipSync,strToU8,unzipSync,strFromU8} from 'fflate'
import {headers} from './record.ts'
const esc=(v:string)=>v.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const kmlStart='<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2">'
function placemark(c:string[]){
 return '<Placemark><name>'+esc([c[0],c[7],c[12]].join(' '))+'</name><description>'+esc(c[1]+' '+c[2]+' เวลาไทย · จุดความร้อน รอตรวจสอบ')+'</description><Point><coordinates>'+Number(c[4])+','+Number(c[3])+',0</coordinates></Point></Placemark>'
}
export function kml(c:string[]){
 return kmlStart+placemark(c)+'</kml>'
}
export function dailyKml(records:string[][]){
 return kmlStart+'<Document>'+records.map(placemark).join('')+'</Document></kml>'
}
export function workbook(c:string[],rest:string[][]=[]){
 const main='http://schemas.openxmlformats.org/spreadsheetml/2006/main'
 const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
 const link=(type:string,target:string)=>strToU8(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/${type}" Target="${target}"/></Relationships>`)
 const rows=[headers,c,...rest].map((row,i)=>'<row r="'+(i+1)+'">'+row.map((v,j)=>{
  const cell='<c r="'+String.fromCharCode(65+j)+(i+1)+'"'
  return i&&j>=3&&j<=6&&v?cell+'><v>'+Number(v)+'</v></c>':cell+' t="inlineStr"><is><t>'+esc(v)+'</t></is></c>'
 }).join('')+'</row>').join('')
 return zipSync({
 '[Content_Types].xml':strToU8('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'),
 '_rels/.rels':link('officeDocument','xl/workbook.xml'),
 'xl/workbook.xml':strToU8(`<workbook xmlns="${main}" xmlns:r="${rel}"><sheets><sheet name="Hotspot" sheetId="1" r:id="rId1"/></sheets></workbook>`),
 'xl/_rels/workbook.xml.rels':link('worksheet','worksheets/sheet1.xml'),
 'xl/worksheets/sheet1.xml':strToU8(`<worksheet xmlns="${main}"><cols><col min="1" max="20" width="25" customWidth="1"/></cols><sheetData>${rows}</sheetData></worksheet>`)
 })
}
export async function readWorkbook(file:File){
 if(file.size>2000000)throw Error('ไฟล์ Excel ต้องไม่เกิน 2 MB')
 let size=0
 const parts=unzipSync(new Uint8Array(await file.arrayBuffer()),{filter:f=>{
  if(!['xl/sharedStrings.xml','xl/worksheets/sheet1.xml'].includes(f.name))return false
  size+=f.originalSize
  if(size>4000000)throw Error('ไฟล์ใหญ่เกินไป')
  return true
 }})
 function xml(path:string){
  const s=strFromU8(parts[path])
  if(s.includes('<!DOCTYPE'))throw Error('รูปแบบไม่รองรับ')
  return new DOMParser().parseFromString(s,'application/xml')
 }
 const strings=parts['xl/sharedStrings.xml']?Array.from(xml('xl/sharedStrings.xml').querySelectorAll('si'),s=>s.textContent||''):[]
 const rows=Array.from(xml('xl/worksheets/sheet1.xml').querySelectorAll('row'),r=>{
  const values:string[]=headers.map(()=>'')
  for(const cell of Array.from(r.querySelectorAll('c'))){
   const ref=cell.getAttribute('r')||''
   if(!/^[A-T]\d+$/.test(ref))continue
   const v=cell.querySelector('v,is')?.textContent?.trim()||''
   values[ref.charCodeAt(0)-65]=cell.getAttribute('t')==='s'?strings[+v]?.trim()||'':v
  }
  return values
 })
 const start=rows.findIndex(r=>headers.every((h,i)=>r[i]===h))
 if(start<0)throw Error('กรุณาใช้ชีตแรกที่มี 20 คอลัมน์ตามแบบ NOAA-20')
 const data=rows.slice(start+1).filter(r=>r.slice(0,19).some(Boolean))
 if(!data.length||data.length>100)throw Error('รองรับ 1–100 จุดต่อไฟล์')
 return data
}
