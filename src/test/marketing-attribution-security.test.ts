// @vitest-environment node
import {afterAll,beforeAll,beforeEach,describe,expect,it,vi} from 'vitest';
import {createPostgresHarness,type PostgresHarness} from './postgres-harness';
import {Database} from '@/server/d1';
import {digest} from '@/lib/accounts';
import {activateSubscription,quoteSubscription} from '@/lib/subscriptions';
import {bindMarketingAccount,marketingOrderStatements,readMarketingContext,resolveMarketingOffer,type MarketingContext} from '@/server/marketing-attribution';
import {exchangeMarketingReport,getPartnerMarketingReport} from '@/server/marketing';
import {GET as reportGet,POST as reportPost} from '@/server/api/marketing';

const bridge=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('@/integrations/supabase/client.server',()=>({supabaseAdmin:{rpc:bridge.rpc}}));
const db=new Database(),now=Date.now(),day=86_400_000;
const member={id:'attribution-member',name:'Private buyer',email:'private-buyer@example.test'};
let harness:PostgresHarness,a:string,b:string,visitA:string,visitB:string,tokenA:string,tokenB:string;
const request=(cookie='',query='')=>new Request('https://samra.test/api/marketing'+query,{headers:{cookie}});
const cookie=(visit:string,token:string)=>'samra_ref='+visit+'.'+token;
const context=(campaignId=a,visitId:string|null=visitA):MarketingContext=>({campaignId,visitId,source:'link',expiresAt:now+30*day});
const buy=(key:string,planId='month',code?:string,ctx:MarketingContext|null=context(),at=now)=>activateSubscription(member,{planId,idempotencyKey:key,...(code?{couponCode:code}:{})},at,ctx);

beforeAll(async()=>{
  harness=await createPostgresHarness();bridge.rpc.mockImplementation(harness.rpc);
  await db.prepare('INSERT INTO player_accounts(id,name,email,created_at,last_login_at) VALUES(?,?,?,?,?)')
    .bind(member.id,member.name,member.email,new Date(now).toISOString(),new Date(now).toISOString()).run();
},60_000);
beforeEach(async()=>{
  await harness.pg.exec(`TRUNCATE marketing_order_attributions,marketing_account_attributions,marketing_visits,
    marketing_campaigns,payment_gateway_settings,subscription_orders,subscription_audit,subscription_coupons,auth_limits CASCADE;
    UPDATE subscription_plans SET enabled=1,price_minor=CASE id WHEN 'month' THEN 3000 WHEN 'day' THEN 1500 ELSE 0 END;`);
  a=crypto.randomUUID();b=crypto.randomUUID();visitA=crypto.randomUUID();visitB=crypto.randomUUID();
  tokenA='a'.repeat(64);tokenB='b'.repeat(64);
  for(const [id,slug,code,visit,token] of [[a,'partner-a','PARTNERA',visitA,tokenA],[b,'partner-b','PARTNERB',visitB,tokenB]]){
    await db.prepare(`INSERT INTO subscription_coupons(id,code,percent_off,enabled,eligible_plan_ids,created_at,updated_at)
      VALUES(?,?,20,1,ARRAY['month'],?,?)`).bind('coupon-'+id,code,now,now).run();
    await db.prepare(`INSERT INTO marketing_campaigns(id,coupon_id,slug,partner_name,enabled,revenue_share_bps,created_at,updated_at)
      VALUES(?,?,?, ?,1,1000,?,?)`).bind(id,'coupon-'+id,slug,'Partner '+slug,now,now).run();
    await db.prepare(`INSERT INTO marketing_visits(id,campaign_id,visitor_key_hash,session_bucket,created_at,last_seen_at)
      VALUES(?,?,?,?,?,?)`).bind(visit,id,await digest(token),Math.floor(now/1800000),now,now).run();
  }
});
afterAll(async()=>{await harness?.close();});

describe('marketing attribution capabilities and atomic order snapshots',()=>{
  it('authenticates visitor tokens, rejecting visit swapping, duplicates and tampering',async()=>{
    expect(await readMarketingContext(request(cookie(visitA,tokenA)),undefined,now)).toEqual(context());
    for(const raw of [cookie(visitB,tokenA),cookie(visitA,tokenB),cookie(visitA,tokenA)+'; '+cookie(visitB,tokenB),cookie(visitA,tokenA)+'.'+(now+day)]){
      expect(await readMarketingContext(request(raw),undefined,now)).toBeNull();
    }
    expect(await readMarketingContext(request(cookie(visitA,tokenA)),undefined,now+30*day)).toBeNull();
    await db.prepare('UPDATE marketing_campaigns SET enabled=0 WHERE id=?').bind(a).run();
    expect(await readMarketingContext(request(cookie(visitA,tokenA)),undefined,now)).toBeNull();
  });
  it('uses stored account attribution across devices, never another account or an expired/disabled campaign',async()=>{
    await bindMarketingAccount(request(cookie(visitA,tokenA)),member.id,now);
    expect(await readMarketingContext(request(),member.id,now+1)).toMatchObject({campaignId:a,source:'account'});
    expect(await readMarketingContext(request(),'test-owner',now+1)).toBeNull();
    expect(await readMarketingContext(request(),member.id,now+30*day)).toBeNull();
    await db.prepare('UPDATE marketing_campaigns SET enabled=0 WHERE id=?').bind(a).run();
    expect(await readMarketingContext(request(),member.id,now+1)).toBeNull();
  });
  it('refreshes a same-campaign visit window before trial, preserving acquisition date and freezing at trial',async()=>{
    await bindMarketingAccount(request(cookie(visitA,tokenA)),member.id,now);
    const revisit=crypto.randomUUID();
    await db.prepare(`INSERT INTO marketing_visits(id,campaign_id,visitor_key_hash,session_bucket,created_at,last_seen_at)
      VALUES(?,?,?,?,?,?)`).bind(revisit,a,await digest(tokenA),Math.floor((now+20*day)/1800000),now+20*day,now+20*day).run();
    const referralRequest=request(cookie(revisit,tokenA));
    await bindMarketingAccount(referralRequest,member.id,now+20*day);
    expect(await db.prepare('SELECT attributed_at,expires_at,visit_id FROM marketing_account_attributions WHERE account_id=?').bind(member.id).first())
      .toMatchObject({attributed_at:now,expires_at:now+50*day,visit_id:revisit});
    const fresh=await readMarketingContext(referralRequest,member.id,now+21*day);
    const trial=await buy('revisit-trial-order','trial12h',undefined,fresh,now+21*day);
    await bindMarketingAccount(request(cookie(visitB,tokenB)),member.id,now+22*day);
    const saved=await readMarketingContext(request(),member.id,now+40*day);
    expect(saved).toMatchObject({campaignId:a,expiresAt:now+50*day,source:'account'});
    const paid=await buy('revisit-trial-converted','month',undefined,saved,now+40*day);
    expect(await db.prepare('SELECT trial_order_id FROM marketing_order_attributions WHERE order_id=?').bind(paid.order.id).first('trial_order_id')).toBe(trial.order.id);
  });
  it('selects a valid influencer code over a different referral with one immutable order snapshot',async()=>{
    const result=await buy('explicit-b-order','month','PARTNERB');
    expect(result.order.couponCode).toBe('PARTNERB');
    const saved=await db.prepare('SELECT * FROM marketing_order_attributions WHERE order_id=?').bind(result.order.id).first();
    expect(saved).toMatchObject({campaign_id:b,source:'code',visit_id:null,revenue_share_bps_snapshot:1000,coupon_code_snapshot:'PARTNERB'});
    expect(await readMarketingContext(request(),member.id,now+1)).toBeNull();
    await db.prepare('UPDATE marketing_campaigns SET revenue_share_bps=9000 WHERE id=?').bind(b).run();
    const replay=await buy('explicit-b-order','month',undefined,context(b,visitB),now+1);
    expect(replay.order.id).toBe(result.order.id);
    expect(await db.prepare('SELECT count(*) AS n FROM marketing_order_attributions').first('n')).toBe(1);
    expect(await db.prepare('SELECT revenue_share_bps_snapshot AS n FROM marketing_order_attributions').first('n')).toBe(1000);
  });
  it('keeps a general coupon discount and referral attribution without stacking discounts',async()=>{
    await db.prepare(`INSERT INTO subscription_coupons(id,code,percent_off,enabled,created_at,updated_at) VALUES('general','سمرة',50,1,?,?)`).bind(now,now).run();
    const result=await buy('general-code-order','month','سمرة');
    expect(result.order).toMatchObject({totalMinor:1500,discountMinor:1500,couponCode:'سمرة'});
    expect(await db.prepare('SELECT campaign_id,coupon_code_snapshot FROM marketing_order_attributions WHERE order_id=?').bind(result.order.id).first())
      .toMatchObject({campaign_id:a,coupon_code_snapshot:'سمرة'});
  });
  it('does not auto-apply an ineligible coupon, while preserving valid referral attribution',async()=>{
    expect(await resolveMarketingOffer(db,member.id,'day',null,context(),now)).toMatchObject({couponCode:null,attribution:context()});
    const result=await buy('ineligible-plan-order','day');
    expect(result.order).toMatchObject({totalMinor:1500,couponCode:null});
    expect(await db.prepare('SELECT campaign_id FROM marketing_order_attributions WHERE order_id=?').bind(result.order.id).first('campaign_id')).toBe(a);
  });
  it('freezes the original trial campaign while allowing a later explicit code to own the paid order',async()=>{
    const trial=await buy('trial-first-order','trial12h');
    expect(await db.prepare('SELECT trial_order_id FROM marketing_account_attributions WHERE account_id=?').bind(member.id).first('trial_order_id')).toBe(trial.order.id);
    await bindMarketingAccount(request(cookie(visitB,tokenB)),member.id,now+1);
    expect(await db.prepare('SELECT campaign_id FROM marketing_account_attributions WHERE account_id=?').bind(member.id).first('campaign_id')).toBe(a);
    const paid=await buy('trial-b-paid-order','month','PARTNERB',context(b,visitB),now+2);
    expect(await db.prepare('SELECT campaign_id,trial_order_id FROM marketing_order_attributions WHERE order_id=?').bind(paid.order.id).first())
      .toMatchObject({campaign_id:b,trial_order_id:null});
    expect(await db.prepare('SELECT count(*) AS n FROM marketing_order_attributions').first('n')).toBe(1);
  });
  it('never claims a trial preceding the referral',async()=>{
    const trial=await buy('old-trial-order','trial12h',undefined,null,now-100);
    await bindMarketingAccount(request(cookie(visitA,tokenA)),member.id,now);
    expect(await db.prepare('SELECT count(*) AS n FROM marketing_account_attributions').first('n')).toBe(0);
    const paid=await buy('old-trial-paid-order');
    expect(await db.prepare('SELECT trial_order_id FROM marketing_order_attributions WHERE order_id=?').bind(paid.order.id).first('trial_order_id')).toBeNull();
    expect(trial.order.id).not.toBe(paid.order.id);
  });
  it('records same-campaign trial conversions only once across retries',async()=>{
    const trial=await buy('campaign-trial-order','trial12h');
    const paid=await buy('campaign-trial-paid','month',undefined,context(),now+1);
    await buy('campaign-trial-paid','month',undefined,context(),now+2);
    expect(await db.prepare('SELECT trial_order_id FROM marketing_order_attributions WHERE order_id=?').bind(paid.order.id).first('trial_order_id')).toBe(trial.order.id);
    expect(await db.prepare('SELECT count(*) AS n FROM marketing_order_attributions').first('n')).toBe(1);
  });
  it('rolls back order, grants and attribution together when the transaction fails',async()=>{
    bridge.rpc.mockImplementation((name,args)=>harness.rpc(name,{stmts:args.stmts.some((s:{sql:string})=>s.sql.includes('INSERT INTO subscription_orders'))
      ?[...args.stmts,{sql:'SELECT missing_marketing_fixture_column',mode:'rows'}]:args.stmts}));
    try{await expect(buy('rollback-trial-order','trial12h')).rejects.toThrow();}finally{bridge.rpc.mockImplementation(harness.rpc);}
    for(const table of ['subscription_orders','subscription_account_trials','marketing_order_attributions','marketing_account_attributions']){
      expect((await harness.pg.query<{n:number}>('SELECT count(*)::int AS n FROM '+table)).rows[0].n).toBe(0);
    }
  });
  it('refuses a mismatched explicit-code snapshot even if a trusted caller passes the wrong context',async()=>{
    const paid=await buy('mismatched-fixture-order','month','PARTNERA',null);
    await db.prepare('DELETE FROM marketing_order_attributions WHERE order_id=?').bind(paid.order.id).run();
    await db.batch(marketingOrderStatements(db,member.id,paid.order.id,{...context(b,null),source:'code'},now));
    expect(await db.prepare('SELECT count(*) AS n FROM marketing_order_attributions').first('n')).toBe(0);
  });
  it('stops expired campaign attribution even with a captured context, preserving existing orders',async()=>{
    await bindMarketingAccount(request(cookie(visitA,tokenA)),member.id,now);
    const existing=await buy('before-campaign-end');
    await db.prepare('UPDATE subscription_coupons SET expires_at=? WHERE id=?').bind(now+1,'coupon-'+a).run();
    expect(await readMarketingContext(request(),member.id,now+1)).toBeNull();
    expect(await resolveMarketingOffer(db,member.id,'month',null,context(),now+1)).toEqual({couponCode:null,attribution:null});
    await expect(quoteSubscription(member,{planId:'month',couponCode:'PARTNERA'},now+1,context())).rejects.toMatchObject({status:400});
    const replay=await buy('before-campaign-end','month',undefined,context(),now+1);
    expect(replay.order.id).toBe(existing.order.id);
    expect(replay.order.couponCode).toBe('PARTNERA');
    await db.prepare('DELETE FROM marketing_order_attributions WHERE order_id=?').bind(existing.order.id).run();
    await db.batch(marketingOrderStatements(db,member.id,existing.order.id,context(),now+1));
    expect(await db.prepare('SELECT count(*) AS n FROM marketing_order_attributions').first('n')).toBe(0);
    await db.prepare("UPDATE subscription_orders SET status='cancelled' WHERE id=?").bind(existing.order.id).run();
    const newer=await buy('after-campaign-end','day',undefined,context(),now+2);
    expect(newer.order.couponCode).toBeNull();
    await db.batch(marketingOrderStatements(db,member.id,newer.order.id,context(),now+2));
    expect(await db.prepare('SELECT count(*) AS n FROM marketing_order_attributions').first('n')).toBe(0);
  });
});

describe('private partner report boundaries',()=>{
  async function token(campaignId=a,value='c'.repeat(64),expiresAt=now+day){
    await db.prepare('UPDATE marketing_campaigns SET dashboard_token_hash=?,dashboard_token_expires_at=? WHERE id=?')
      .bind(await digest(value),expiresAt,campaignId).run();
    return value;
  }
  it('exchanges one capability to a secure scoped cookie and reports aggregates without buyer identities',async()=>{
    await buy('private-report-order');
    const value=await token(),response=await exchangeMarketingReport(request(),{campaignId:a,token:value},now);
    expect(await response.json()).toEqual({ok:true});
    const setCookie=response.headers.get('set-cookie')!;
    expect(setCookie).toContain('HttpOnly');expect(setCookie).toContain('Secure');expect(setCookie).toContain('Path=/api/marketing');
    const result=await getPartnerMarketingReport(request(setCookie.split(';')[0],'?campaignId='+a),now+1);
    expect(result.metrics.pendingOrders).toBe(1);
    const serialized=JSON.stringify(result);
    for(const secret of [member.id,member.name,member.email,tokenA,value,'visitor_key_hash','dashboard_token_hash'])expect(serialized).not.toContain(secret);
  });
  it('denies cross-campaign, forged, duplicated, expired and revoked report capabilities',async()=>{
    const value=await token(),valid='samra_partner='+a+'.'+value;
    for(const [raw,id] of [[valid,b],['samra_partner='+a+'.'+'d'.repeat(64),a],[valid+'; '+valid,a]]){
      await expect(getPartnerMarketingReport(request(raw,'?campaignId='+id),now)).rejects.toMatchObject({status:403});
    }
    await expect(exchangeMarketingReport(request(),{campaignId:b,token:value},now)).rejects.toMatchObject({status:403});
    await expect(getPartnerMarketingReport(request(valid,'?campaignId='+a),now+day)).rejects.toMatchObject({status:403});
    await db.prepare('UPDATE marketing_campaigns SET dashboard_token_hash=NULL,dashboard_token_expires_at=NULL WHERE id=?').bind(a).run();
    await expect(getPartnerMarketingReport(request(valid,'?campaignId='+a),now)).rejects.toMatchObject({status:403});
  });
  it('rejects cross-origin token exchange and marks every report response private and unindexable',async()=>{
    const value=await token();
    const rejected=await reportPost(new Request('https://samra.test/api/marketing',{method:'POST',headers:{origin:'https://evil.test','content-type':'application/json'},body:JSON.stringify({action:'exchange',campaignId:a,token:value})}));
    expect(rejected.status).toBe(403);expect(rejected.headers.get('set-cookie')).toBeNull();
    for(const response of [rejected,await reportGet(request('','?campaignId='+a))]){
      expect(response.headers.get('cache-control')).toBe('private, no-store');
      expect(response.headers.get('referrer-policy')).toBe('no-referrer');
      expect(response.headers.get('x-robots-tag')).toContain('noindex');
    }
  });
  it('keeps all four marketing stores inaccessible to browser database roles',async()=>{
    for(const role of ['anon','authenticated'])for(const table of ['marketing_campaigns','marketing_visits','marketing_account_attributions','marketing_order_attributions']){
      await expect(harness.pg.transaction(async tx=>{await tx.exec('SET LOCAL ROLE '+role);await tx.query('SELECT * FROM '+table);})).rejects.toMatchObject({code:'42501'});
    }
  });
  it('opens a readable slug only with the correct capability, retaining legacy ID access',async()=>{
    const value=await token(),response=await exchangeMarketingReport(request(),{slug:'partner-a',token:value},now);
    const reportCookie=response.headers.get('set-cookie')!.split(';')[0];
    expect((await getPartnerMarketingReport(request(reportCookie,'?slug=partner-a'),now+1)).campaign.id).toBe(a);
    expect((await getPartnerMarketingReport(request(reportCookie,'?campaignId='+a),now+1)).campaign.id).toBe(a);
    await expect(exchangeMarketingReport(request(),{slug:'partner-b',token:value},now)).rejects.toMatchObject({status:403});
    await expect(getPartnerMarketingReport(request(reportCookie,'?slug=partner-b'),now)).rejects.toMatchObject({status:403});
    await expect(exchangeMarketingReport(request(),{slug:'missing-partner',token:value},now)).rejects.toMatchObject({status:403});
    await expect(getPartnerMarketingReport(request(reportCookie,'?slug=missing-partner'),now)).rejects.toMatchObject({status:403});
    await expect(exchangeMarketingReport(request(),{slug:'partner-a',campaignId:a,token:value},now)).rejects.toMatchObject({status:400});
    await expect(getPartnerMarketingReport(request(reportCookie,'?slug=partner-a&campaignId='+a),now)).rejects.toMatchObject({status:400});
  });
  it('keeps historical slug reports after campaign expiry, but rejects renamed or revoked links',async()=>{
    const value=await token(),reportCookie='samra_partner='+a+'.'+value;
    await db.prepare('UPDATE subscription_coupons SET expires_at=? WHERE id=?').bind(now,'coupon-'+a).run();
    expect((await getPartnerMarketingReport(request(reportCookie,'?slug=partner-a'),now+1)).campaign.endsAt).toBe(now);
    await db.prepare('UPDATE marketing_campaigns SET slug=? WHERE id=?').bind('partner-renamed',a).run();
    await expect(getPartnerMarketingReport(request(reportCookie,'?slug=partner-a'),now+2)).rejects.toMatchObject({status:403});
    expect((await getPartnerMarketingReport(request(reportCookie,'?slug=partner-renamed'),now+2)).campaign.id).toBe(a);
    await db.prepare('UPDATE marketing_campaigns SET dashboard_token_hash=NULL,dashboard_token_expires_at=NULL WHERE id=?').bind(a).run();
    await expect(getPartnerMarketingReport(request(reportCookie,'?slug=partner-renamed'),now+3)).rejects.toMatchObject({status:403});
  });
});
