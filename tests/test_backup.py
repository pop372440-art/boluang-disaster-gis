import backup as b
import unittest
class Mock:
 def __init__(self,x):self.x=x
 def execute(self,s,args):
  self.value=len(self.x) if 'length' in s else self.x[args[0]-1:args[0]+11999]
  return self
 def fetchone(self):return [self.value]
class Test(unittest.TestCase):
 def test_photo(self):
  x=b.io.BytesIO();b.Image.effect_noise((800,400),100).convert('RGB').save(x,'JPEG',exif=b'Exif\0\0test')
  raw=b.base64.b64encode(x.getvalue()).decode()
  self.assertGreater(len(raw),12000)
  self.assertNotIn(b'Exif',b.photo(Mock(raw),'mock',0))
  self.assertRaises(Exception,b.photo,Mock(raw[:-7]),'mock',0)
 def test_pdf(self):
  x=b.io.BytesIO();b.Image.new('RGB',(800,400),'teal').save(x,'JPEG')
  args=('00000000-0000-4000-8000-000000000000',b.datetime(2026,12,26,5,0,tzinfo=b.TZ),['','','12','บ้านบ่อพะแวน','18.123456789','98.123456789','ไม่พบเหตุ',''],4,'ไม่มี',[(i,x.getvalue()) for i in range(1,6)])
  p=b.render(*args);self.assertEqual(p,b.render(*args))
  doc=b.fitz.open(stream=p,filetype='pdf');self.assertEqual(len(doc),3)
  for i,page in enumerate(doc):page.get_pixmap(clip=b.fitz.Rect(40,125,560,300)).save(f'/tmp/test{i}.png')
