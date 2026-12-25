import os, io, csv, json, base64, hashlib, hmac, re, uuid
from datetime import datetime, timezone, timedelta
from http.server import BaseHTTPRequestHandler
from decimal import Decimal
import psycopg, requests, fitz
from shapely.geometry import shape, Point
from PIL import Image, ImageOps, ImageDraw, ImageFont
from reportlab.pdfgen.canvas import Canvas
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader
import reportlab
from pathlib import Path
ROOT='1iJupP9boLbCZkJ62Oh1LKEmhFjivNFhp'
USERS={'susytyhow@gmail.com','pop372440@gmail.com'}
FOLDER='application/vnd.google-apps.folder'
API='https://www.googleapis.com/drive/v3/files'
TZ=timezone(timedelta(hours=7))
MONTHS='มกราคม กุมภาพันธ์ มีนาคม เมษายน พฤษภาคม มิถุนายน กรกฎาคม สิงหาคม กันยายน ตุลาคม พฤศจิกายน ธันวาคม'.split()
def check(ok):
 if not ok: raise ValueError('verification failed')
def digest(b): return hashlib.sha256(b).hexdigest()
def call(method,url,**kw):
 r=requests.request(method,url,timeout=15,allow_redirects=False,**kw)
 check(200<=r.status_code<300)
 return r
class Drive:
 def __init__(self):
  token=call('POST','https://oauth2.googleapis.com/token',data=dict(grant_type='refresh_token',client_id=os.environ['GOOGLE_CLIENT_ID'],client_secret=os.environ['GOOGLE_CLIENT_SECRET'],refresh_token=os.environ['GOOGLE_REFRESH_TOKEN'])).json()['access_token']
  self.headers={'Authorization':'Bearer '+token}
 def get(self,path='',**params):
  return call('GET',API+path,headers=self.headers,params=params)
 def acl(self,id):
  p=self.get('/'+id+'/permissions',fields='nextPageToken,permissions(type,emailAddress,deleted,role)',pageSize=100).json()
  a=p['permissions']
  check(not p.get('nextPageToken') and len(a)==2 and all(x['type']=='user' and not x.get('deleted') for x in a) and {x['emailAddress'] for x in a}==USERS)
 def children(self,id):
  self.acl(id)
  out={}; token=None
  while True:
   r=self.get(q=f"'{id}' in parents and trashed=false",fields='nextPageToken,incompleteSearch,files(id,name,mimeType)',pageSize=1000,pageToken=token).json()
   check(not r.get('incompleteSearch'))
   for f in r['files']:
    check(f['name'] not in out and not f['mimeType'].endswith('.shortcut'))
    out[f['name']]=f
   token=r.get('nextPageToken')
   if not token:return out
 def read(self,id):
  self.acl(id)
  return self.get('/'+id,alt='media').content
 def ensure(self,parent,name,mime=FOLDER,body=None):
  files=self.children(parent)
  if name not in files:
   meta=dict(name=name,parents=[parent],mimeType=mime)
   if body is None:r=call('POST',API,headers=self.headers,json=meta)
   else:
    b=uuid.uuid4().hex
    data=(f'--{b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+json.dumps(meta)+f'\r\n--{b}\r\nContent-Type: {mime}\r\n\r\n').encode()+body+f'\r\n--{b}--\r\n'.encode()
    r=call('POST','https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart',headers={**self.headers,'Content-Type':'multipart/related; boundary='+b},data=data)
   files=self.children(parent)
   check(files[name]['id']==r.json()['id'])
  f=files[name];check(f['mimeType']==mime)
  self.acl(f['id'])
  if body is not None:check(self.read(f['id'])==body)
  return f['id']
class Pending(Exception): pass
def registry(d,pid,t,lat,lng,result,damage):
 roots=d.children(ROOT); matches=[]; rows={}; villages=set()
 for label,f in roots.items():
  m=re.fullmatch(r'หมู่ (0[1-9]|1[0-3]) (.+)',label)
  if not m:continue
  n=int(m[1]);name=m[2];check(n not in villages and f['mimeType']==FOLDER);villages.add(n)
  files=d.children(f['id'])
  features=json.loads(d.read(files['boundary.geojson']['id']))['features']
  check(features)
  for feat in features:
   prop=feat['properties'];check(int(prop['moo'])==n and prop['name']==name)
   poly=shape(feat['geometry']);check(poly.is_valid and not poly.is_empty and poly.geom_type in ('Polygon','MultiPolygon'))
   pt=Point(float(lng),float(lat));check(poly.boundary.distance(pt)>1e-11)
   if poly.contains(pt):matches.append((n,name,f['id']))
  lines=csv.reader(io.StringIO(d.read(files['patrol.csv']['id']).decode('utf-8-sig')),strict=True)
  check(next(lines)=='เลขภารกิจ,วันที่และเวลา,หมู่ที่,หมู่บ้าน,ละติจูด,ลองจิจูด,ผลการตรวจ,พื้นที่เสียหาย_ไร่'.split(','))
  for row in lines:
   key=str(uuid.UUID(row[0]));check(len(row)==8 and key not in rows and int(row[2])==n and row[3]==name)
   rows[key]=row
 check(len(villages)==13 and len(matches)==1)
 n,name,parent=matches[0]
 if pid not in rows:raise Pending()
 r=rows[pid];check(int(r[2])==n and datetime.fromisoformat(r[1])==t and r[1].endswith('+07:00') and Decimal(r[4])==Decimal(str(lat)) and Decimal(r[5])==Decimal(str(lng)) and r[6]==result and (r[7]=='' if damage is None else Decimal(r[7])==Decimal(str(damage))))
 return parent,r
def photo(db,pid,i):
 if i is None:expr='photo';table='public.fire_patrols where id=%s'
 else:
  check(i in range(5));expr=f'(images->>{i})';table='patrol_private.drive_outbox where patrol_id=%s'
 size=db.execute(f'select length({expr}) from {table}',(pid,)).fetchone()[0]
 check(0<size<=5000000);parts=[]
 for start in range(1,size+1,12000):
  part=db.execute(f'select substring({expr} from %s for 12000) from {table}',(start,pid)).fetchone()[0]
  check(len(part)==min(12000,size-start+1));parts.append(part)
 s=''.join(parts);check(len(s)==size)
 raw=base64.b64decode(s.removeprefix('data:image/jpeg;base64,'),validate=True)
 im=Image.open(io.BytesIO(raw));check(im.width*im.height<=24000000 and im.format in ('JPEG','PNG','WEBP'))
 im=ImageOps.exif_transpose(im).convert('RGB');im.info.clear()
 buf=io.BytesIO();im.save(buf,'JPEG',quality=92)
 return buf.getvalue()
def render(pid,t,r,team,obs,photos):
 out=io.BytesIO();c=Canvas(out,pagesize=A4,invariant=1)
 fonts={}
 for i in range(0,len(photos),2):
  im=Image.new('RGB',(1654,2339),'white');g=ImageDraw.Draw(im)
  def line(x,y,s,size=34,bold=False):
   for a in re.findall(r'[\x00-\x7f]+|[^\x00-\x7f]+',s):
    path=Path(reportlab.__file__).parent/'fonts/Vera.ttf' if a.isascii() or a=='—' else Path(__file__).parent/('Bold.ttf' if bold else 'Regular.ttf')
    if (path,size) not in fonts:fonts[path,size]=ImageFont.truetype(str(path),size)
    font=fonts[path,size];g.text((x,y+size*1.3),a,font=font,anchor='ls',fill='#143c34' if bold else '#171717');x+=g.textlength(a,font=font)
   check(x<=1534)
  line(120,100,'เทศบาลตำบลบ่อหลวง',36,True);line(120,165,'รายงานผลการลาดตระเวนไฟป่า',56,True)
  g.line((120,265,1534,265),'#143c34',4)
  line(120,285,f'เลขภารกิจ {pid}    หน้า {i//2+1}/{(len(photos)+1)//2}',30)
  vals=[f'{t.day} {MONTHS[t.month-1]} {t.year+543} เวลา {t:%H:%M:%S} น.',f'หมู่ {r[2]} {r[3]}',r[4]+', '+r[5],f'{team} นาย' if team is not None else '—',r[6],r[7] or '—',obs or '—']
  for j,(label,val) in enumerate(zip(['วันและเวลา','พื้นที่','พิกัด','กำลังพล','ผลการตรวจ','พื้นที่เสียหาย (ไร่)','ปัญหาและอุปสรรค'],vals)):
   line(120,370+j*64,label,34,True);line(485,370+j*64,val)
  for j,(n,raw) in enumerate(photos[i:i+2]):
   y=855+600*j;pic=Image.open(io.BytesIO(raw)).convert('RGB');pic.thumbnail((1414,515))
   im.paste(pic,((1654-pic.width)//2,y+(515-pic.height)//2));line(120,y+520,f'ภาพที่ {n:02d}',28)
  for x,name in [(145,'ผู้รายงาน'),(875,'ผู้รับรอง')]:
   line(x,2100,'ลงชื่อ');g.line((x+110,2145,x+595,2145),'black',2);line(x+210,2170,name,32)
  c.drawImage(ImageReader(im),0,0,*A4);c.showPage()
 c.save();pdf=out.getvalue()
 with fitz.open(stream=pdf,filetype='pdf') as doc:
  check(len(doc)==(len(photos)+1)//2)
  for page in doc:
   pix=page.get_pixmap();check(pix.height>pix.width and min(pix.samples)<80)
 return pdf
def process(db,d,q):
 pid=str(uuid.UUID(q['id']));check(pid==q['id'] and q['action'] in ('review','approve'))
 check(pid not in '41bb9f9a-98c1-4c16-8900-6a7e134f9a3a ad0b9fc4-0c94-4dd2-8e90-69052fc1ce7b 22abc5e4-8b3e-497d-ae86-79a16668d6da d34f2cc7-3986-4bbf-8d23-719294ce61dd c14e6eec-2499-45cf-8d69-fad7cc422f35'.split())
 users=db.execute("select u.id,u.email from auth.users u join public.staff_profiles s on s.user_id=u.id where u.email=any(%s) and s.active and s.role in ('admin','operator') and u.deleted_at is null and (u.banned_until is null or u.banned_until<now())",(list(USERS),)).fetchall()
 check(len(users)==2 and {x[1] for x in users}==USERS and q['reviewer'] in {str(x[0]) for x in users})
 t,lat,lng,result,damage=db.execute('select occurred_at,lat,lng,result,damage_rai from public.fire_patrols where id=%s',(pid,)).fetchone()
 check(t.tzinfo and result in 'ไม่พบเหตุ พบกลุ่มควัน พบไฟป่า อยู่ระหว่างควบคุมเพลิง ควบคุมเพลิงได้แล้ว ขอสนับสนุนกำลังเพิ่มเติม เสร็จสิ้นการตรวจ'.split())
 t=t.astimezone(TZ);parent,r=registry(d,pid,t,lat,lng,result,damage)
 created,obs,team,_=db.execute('select created_at,obstacles,team_size,length(photo) from public.fire_patrols where id=%s',(pid,)).fetchone()
 check(created>=datetime(2026,12,23,15,35,tzinfo=TZ) and obs in (None,'','-','ไม่มี','ไม่มีอุปสรรค','ไม่มีปัญหา','ไม่มีปัญหาและอุปสรรค','ทางลาดชัน','ถนนลื่น','ฝนตก','ลมแรง','สัญญาณโทรศัพท์ไม่เสถียร'))
 names=[str(t.year+543),MONTHS[t.month-1],f'{t:%d-%m}-{t.year+543}_{t:%H%M}_{pid}']
 existing={};current=parent
 for name in names:
  sub=d.children(current)
  if name not in sub:break
  check(sub[name]['mimeType']==FOLDER);current=sub[name]['id']
 else:
  existing=d.children(current)
  for f in existing.values():d.acl(f['id'])
 rows=db.execute('select jsonb_array_length(images) from patrol_private.drive_outbox where patrol_id=%s',(pid,)).fetchall()
 check(len(rows)<=1);count=rows[0][0] if rows else 0;check(0<=count<=5)
 images=[photo(db,pid,i) for i in range(count)] if count else [photo(db,pid,None)]
 response=dict(id=pid,aclVerified=True,csvVerified=True,eligible=True)
 if q['action']=='review':
  check(sum(map(len,images))<3200000)
  return dict(response,images=[base64.b64encode(x).decode() for x in images])
 decisions=q['decisions'];check(len(decisions)==len(images))
 selected=[]
 for i,(x,b) in enumerate(zip(decisions,images)):
  check(x['index']==i and x['digest']==digest(b) and type(x['approved']) is bool)
  if x['approved']:selected.append((i+1,b))
 check(selected)
 files={f'ภาพที่ {i:02d}.jpg':b for i,b in selected}
 files['รายงานภารกิจ.pdf']=render(pid,t,r,team,obs,selected)
 check(set(existing)<=set(files))
 for name,f in existing.items():check(d.read(f['id'])==files[name])
 for name in names:parent=d.ensure(parent,name)
 for name,b in files.items():d.ensure(parent,name,'image/jpeg' if name.endswith('jpg') else 'application/pdf',b)
 final=d.children(parent);check(set(final)==set(files))
 for name,f in final.items():check(d.read(f['id'])==files[name])
 return dict(response,pdfVerified=True,verifiedDigests=[digest(b) for _,b in selected])
class handler(BaseHTTPRequestHandler):
 def do_POST(self):
  status=403;data={}
  try:
   key=os.environ['PATROL_BACKUP_TOKEN']
   check(len(key)>=32 and hmac.compare_digest(self.headers.get('Authorization',''),'Bearer '+key))
   size=int(self.headers['Content-Length']);check(0<size<=4096)
   q=json.loads(self.rfile.read(size))
   with psycopg.connect(os.environ['PATROL_DATABASE_URL'],sslmode='verify-full',sslrootcert='system',connect_timeout=10) as db:
    db.read_only=True
    db.isolation_level=psycopg.IsolationLevel.REPEATABLE_READ
    if q['action']=='approve':
     check(db.execute('select pg_try_advisory_xact_lock(hashtextextended(%s,0))',(str(uuid.UUID(q['id'])),)).fetchone()[0])
    data=process(db,Drive(),q)
   status=200
  except Pending:status=409
  except Exception:status=503
  self.send_response(status);self.send_header('Content-Type','application/json');self.send_header('Cache-Control','private,no-store');self.end_headers();self.wfile.write(json.dumps(data if status==200 else {}).encode())
