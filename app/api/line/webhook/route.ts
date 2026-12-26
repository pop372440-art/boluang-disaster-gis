import {validPair,VIP_ID,groupName} from '@/lib/environment/vip'
import { environmentAdminClient } from '@/lib/environment/server/alert-store';
import { verifyLineSignature } from '@/lib/environment/line-messaging';
import { parseLineGroupRegistration, registrationSuccessText } from '@/lib/environment/line-registration';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type LineEvent = {
  type?: string;
  replyToken?: string;
  timestamp?: number;
  source?: { type?: 'user' | 'group' | 'room'; userId?: string; groupId?: string; roomId?: string };
  message?: { type?: string; text?: string };
};

async function replyRegistration(replyToken: string | undefined, text: string) {
  const accessToken = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  if (!replyToken || !accessToken) return false;
  const response = await fetch('https://api.line.me/v2/bot/message/reply', {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ replyToken, messages: [{ type: 'text', text }] }),
  });
  return response.ok;
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  if (!verifyLineSignature(rawBody, request.headers.get('x-line-signature'), process.env.LINE_CHANNEL_SECRET)) {
    return Response.json({ ok: false, error: 'invalid signature' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  }
  const payload = JSON.parse(rawBody || '{}') as { events?: LineEvent[] };
  const registrationSecret = process.env.LINE_GROUP_REGISTRATION_TOKEN;

  const client = environmentAdminClient();
  let registered = 0;
  for (const event of payload.events ?? []) {
    const registration = parseLineGroupRegistration(event.message?.type === 'text' ? event.message.text : undefined);
    const targetId = event.source?.groupId ?? event.source?.roomId;
    if(event.source?.groupId&&event.message?.type==='text'&&validPair((event.message.text||'').trim())){
      const id=event.source.groupId
      const name=await groupName(id)
      if(name){
        // A fixed key permits only the first binding. Keep it out of legacy broadcasts.
        const {error}=await client.from('line_group_destinations').insert({id:VIP_ID,line_target_id:id,target_type:'group',audience:'staff',routing_scope:'all',active:false,display_name:name})
        if(!error)registered++
      }
      continue
    }
    if (!registrationSecret || !registration || registration.token !== registrationSecret || !targetId) continue;
    const existing=await client.from('line_group_destinations').select('id').eq('line_target_id',targetId).maybeSingle()
    if(existing.error||existing.data?.id===VIP_ID)continue
    const { error } = await client.from('line_group_destinations').upsert({
      line_target_id: targetId,
      target_type: event.source?.groupId ? 'group' : 'room',
      audience: registration.audience,
      routing_scope: registration.routingScope,
      active: true,
      last_event_at: event.timestamp ? new Date(event.timestamp).toISOString() : new Date().toISOString(),
    }, { onConflict: 'line_target_id' });
    if (error) throw error;
    registered += 1;
    const replied = await replyRegistration(event.replyToken, registrationSuccessText(registration.audience, registration.routingScope));
    if (!replied) console.error(JSON.stringify({ event: 'line_group_registered_without_reply', audience: registration.audience, at: new Date().toISOString() }));
  }
  return Response.json({ ok: true, registered }, { headers: { 'Cache-Control': 'no-store' } });
}
