import {staffServerClient} from '@/lib/staff/security'

export async function GET(req:Request) {
  const value=new URL(req.url).searchParams.get('moo')??'0'
  if(!/^(?:[0-9]|1[0-3])$/.test(value)) return Response.json({error:'INVALID_MOO'},{status:400})
  try {
    const db=staffServerClient()
    const [summary,detail]=await Promise.all([
      db.from('executive_forest_areas').select('moo,zone_name,rai,reserve,park,reference,overlap').order('moo'),
      db.from('executive_forest_areas').select('features').eq('moo',Number(value)).single()
    ])
    if(summary.error||detail.error||summary.data.length!==15||!Array.isArray(detail.data.features)) throw Error()
    return Response.json({areas:summary.data,features:detail.data.features},{
      headers:{'Cache-Control':'public, max-age=300, s-maxage=3600, stale-while-revalidate=600'}
    })
  } catch {
    return Response.json({error:'FORESTS_UNAVAILABLE'},{status:503,headers:{'Cache-Control':'no-store'}})
  }
}
