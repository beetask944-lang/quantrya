import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/api/public/live-finances')({
  server: { handlers: { POST: async ({ request }) => {
    const token = request.headers.get('authorization')?.replace(/^Bearer /,'');
    if (!token) return new Response('Unauthorized',{status:401});
    const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
    const { data: session } = await db.from('platform_sessions').select('email,role').eq('token',token).maybeSingle();
    if (!session) return new Response('Unauthorized',{status:401});
    const { data: account } = await db.from('platform_accounts').select('role,status').eq('email',session.email).maybeSingle();
    if (!account || account.status !== 'active') return new Response('Unauthorized',{status:401});
    const admin = account.role === 'admin' && session.role === 'admin';
    const previous = (await request.json().catch(()=>({}))).revision;
    const started=Date.now();
    while (!request.signal.aborted) {
      const queries = [db.from('platform_trades').select('id,email,data'),db.from('platform_investments').select('id,email,status,profit_adjustment,collected,close_status,pending_collect,collect_status'),db.from('platform_holdings').select('email,sym,pnl_adjustment,units,cost_usd')];
      const adjust = db.from('platform_settings').select('key,value').like('key', admin ? 'portfolio-adjust:%' : `portfolio-adjust:${String(session.email).toLowerCase().trim()}`);
      const results = await Promise.all([...queries.map(query => admin ? query : query.eq('email',session.email)), adjust]);
      if (results.some(result=>result.error)) return new Response('Unavailable',{status:503});
      const bytes=new TextEncoder().encode(JSON.stringify(results.map(result=>result.data)));
      const digest=await crypto.subtle.digest('SHA-256',bytes);
      const revision=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
      if (previous!==revision || Date.now()-started>20000) return Response.json({revision},{headers:{'Cache-Control':'no-store'}});
      await new Promise(resolve=>setTimeout(resolve,500));
    }
    return new Response(null,{status:204});
  } } },
});
