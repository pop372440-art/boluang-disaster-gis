import {zipSync,strToU8} from 'fflate'
const esc=(v:string)=>v.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
export function workbook(matrix:(string|number)[][]){
 const main='http://schemas.openxmlformats.org/spreadsheetml/2006/main'
 const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
 const link=(type:string,target:string)=>strToU8(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/${type}" Target="${target}"/></Relationships>`)
 const rows=matrix.map((row,i)=>'<row r="'+(i+1)+'">'+row.map((v,j)=>{
  const cell='<c r="'+String.fromCharCode(65+j)+(i+1)+'"'
  return typeof v==='number'?cell+'><v>'+Number(v)+'</v></c>':cell+' t="inlineStr"><is><t>'+esc(v)+'</t></is></c>'
 }).join('')+'</row>').join('')
 return zipSync({
 '[Content_Types].xml':strToU8('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'),
 '_rels/.rels':link('officeDocument','xl/workbook.xml'),
 'xl/workbook.xml':strToU8(`<workbook xmlns="${main}" xmlns:r="${rel}"><sheets><sheet name="Fire" sheetId="1" r:id="rId1"/></sheets></workbook>`),
 'xl/_rels/workbook.xml.rels':link('worksheet','worksheets/sheet1.xml'),
 'xl/worksheets/sheet1.xml':strToU8(`<worksheet xmlns="${main}"><cols><col min="1" max="20" width="25" customWidth="1"/></cols><sheetData>${rows}</sheetData></worksheet>`)
 })
}
