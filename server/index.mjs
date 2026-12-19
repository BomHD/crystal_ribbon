import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { createClient } from '@supabase/supabase-js';

const app = express();
app.use(cors({ origin: process.env.FRONTEND_ORIGIN ? process.env.FRONTEND_ORIGIN.split(',').map(x=>x.trim()) : true }));
app.use(express.json({ limit: '256kb' }));
const supabaseUrl = process.env.SUPABASE_URL;
const anonKey = process.env.SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const adminDb = supabaseUrl && serviceKey ? createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } }) : null;
const authDb = supabaseUrl && anonKey ? createClient(supabaseUrl, anonKey, { auth: { persistSession: false } }) : null;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const nowIso = () => new Date().toISOString();
function configured(res) { if (!adminDb || !authDb) { res.status(503).json({error:'Backend is not configured. Set Supabase environment variables.'}); return false; } return true; }
async function requireUser(req,res,next) {
  if (!configured(res)) return;
  const token=(req.headers.authorization||'').replace(/^Bearer\s+/i,'');
  if(!token) return res.status(401).json({error:'Sign-in required.'});
  const {data,error}=await authDb.auth.getUser(token);
  if(error||!data?.user) return res.status(401).json({error:'Invalid or expired session.'});
  req.user=data.user; next();
}
async function requireAdmin(req,res,next) {
  return requireUser(req,res,async()=>{
    const {data,error}=await adminDb.from('profiles').select('role').eq('id',req.user.id).single();
    if(error||data?.role!=='admin') return res.status(403).json({error:'Admin only.'});
    next();
  });
}
app.get('/api/health',(_req,res)=>res.json({ok:true,service:'crystal-ribbon-api',payments:false}));
app.get('/health',(_req,res)=>res.json({ok:true,service:'crystal-ribbon-api',payments:false}));

// A purchase immediately claims the single-copy product. A conditional update prevents two buyers reserving it.
app.post('/api/checkout/request',requireUser,async(req,res)=>{
  let claimedProductId=null;
  try {
    const productId=String(req.body?.productId||'');
    if(!UUID_RE.test(productId)) return res.status(400).json({error:'Invalid product.'});
    const buyerContact=String(req.body?.buyerContact||'').trim();
    if(buyerContact&&(buyerContact.length<3||buyerContact.length>100||/[\u0000-\u001f]/.test(buyerContact))) return res.status(400).json({error:'ช่องทางติดต่อต้องยาว 3-100 ตัวอักษร'});
    const {data:profile,error:profileError}=await adminDb.from('profiles').select('role').eq('id',req.user.id).single();
    if(profileError||!profile||profile.role==='admin') return res.status(403).json({error:'Customer account required.'});
    const {data:product,error:productError}=await adminDb.from('products').select('id,name,price_satang,sale_price_satang,status').eq('id',productId).single();
    if(productError||!product||product.status!=='active') return res.status(409).json({error:'สินค้านี้ไม่พร้อมขายหรือถูกจองแล้ว'});
    // Price actually charged: the sale price when one is set and lower than the regular price.
    const regular=Number(product.price_satang), sale=product.sale_price_satang==null?0:Number(product.sale_price_satang);
    const unit=(sale>0&&sale<regular)?sale:regular;
    const {data:open,error:openError}=await adminDb.from('orders').select('id').eq('buyer_id',req.user.id).in('status',['reserved','negotiating','processing']).limit(1);
    if(openError) throw openError;
    // Claim first; only one request can change active -> reserved.
    const {data:claimed,error:claimError}=await adminDb.from('products').update({status:'reserved',updated_at:nowIso()}).eq('id',productId).eq('status','active').select('id').maybeSingle();
    if(claimError) throw claimError;
    if(!claimed) return res.status(409).json({error:'สินค้านี้ถูกจองโดยลูกค้าคนอื่นแล้ว'});
    claimedProductId=productId;
    const orderNumber=`CR-${Date.now()}-${Math.random().toString(36).slice(2,7).toUpperCase()}`;
    const {data:order,error:orderError}=await adminDb.from('orders').insert({order_number:orderNumber,buyer_id:req.user.id,total_satang:unit,status:'reserved',buyer_contact:buyerContact||null}).select('id').single();
    if(orderError) throw orderError;
    const {error:itemError}=await adminDb.from('order_items').insert({order_id:order.id,product_id:product.id,product_name:product.name,unit_price_satang:unit,quantity:1});
    if(itemError) { await adminDb.from('orders').delete().eq('id',order.id); throw itemError; }
    res.status(201).json({orderNumber,orderId:order.id,status:'reserved',productName:product.name,price:unit/100});
  } catch(err) {
    console.error('checkout request failed',err);
    if(claimedProductId) await adminDb.from('products').update({status:'active',updated_at:nowIso()}).eq('id',claimedProductId).eq('status','reserved');
    res.status(500).json({error:'สร้างคำสั่งซื้อไม่สำเร็จ กรุณาลองอีกครั้ง'});
  }
});

// Admin-only status workflow. Cancelling frees the reserved item; completing marks it sold.
app.patch('/api/orders/:id/status',requireAdmin,async(req,res)=>{
  const id=String(req.params.id||''), status=String(req.body?.status||'');
  if(!UUID_RE.test(id)) return res.status(400).json({error:'Invalid order id.'});
  if(!['negotiating','processing','completed','cancelled'].includes(status)) return res.status(400).json({error:'Invalid order status.'});
  try {
    const {data:order,error}=await adminDb.from('orders').select('id,status,order_items(product_id)').eq('id',id).single();
    if(error||!order) return res.status(404).json({error:'Order not found.'});
    if(['completed','cancelled'].includes(order.status)) return res.status(409).json({error:'คำสั่งซื้อนี้ปิดแล้ว'});
    const {data:updated,error:updateError}=await adminDb.from('orders').update({status,updated_at:nowIso()}).eq('id',id).not('status','in','(completed,cancelled)').select('id').maybeSingle();
    if(updateError) throw updateError;
    if(!updated) return res.status(409).json({error:'สถานะคำสั่งซื้อเปลี่ยนไปแล้ว กรุณารีเฟรช'});
    const productId=order.order_items?.[0]?.product_id;
    if(productId && status==='completed') await adminDb.from('products').update({status:'sold',updated_at:nowIso()}).eq('id',productId).eq('status','reserved');
    if(productId && status==='cancelled') await adminDb.from('products').update({status:'active',updated_at:nowIso()}).eq('id',productId).eq('status','reserved');
    res.json({ok:true,status});
  } catch(err) { console.error('status update failed',err); res.status(500).json({error:'อัปเดตสถานะไม่สำเร็จ'}); }
});

// Nickname login: look up the account's email on the server (never sent to the browser), then sign in with the password.
const NICK_RE = /^[\p{L}\p{M}\p{N} _.\-]{2,40}$/u;
const cleanNick = v => { const n = String(v||'').trim(); return NICK_RE.test(n) ? n : null; };
const escLike = s => s.replace(/[\\%_]/g, m => '\\' + m);
app.post('/api/auth/check-nickname',async(req,res)=>{
  if(!configured(res)) return;
  const nick=cleanNick(req.body?.nickname);
  if(!nick) return res.status(400).json({error:'ชื่อเล่นไม่ถูกต้อง'});
  const {data,error}=await adminDb.from('profiles').select('id').ilike('display_name',escLike(nick)).limit(1);
  if(error){ console.error('check nickname failed',error); return res.status(500).json({error:'ตรวจสอบชื่อเล่นไม่สำเร็จ'}); }
  res.json({available:!(data&&data.length)});
});
app.post('/api/auth/login',async(req,res)=>{
  if(!configured(res)) return;
  const fail=()=>res.status(401).json({error:'ชื่อเล่นหรือรหัสผ่านไม่ถูกต้อง'});
  try {
    const nick=cleanNick(req.body?.nickname), password=String(req.body?.password||'');
    if(!nick||!password||password.length>200) return fail();
    const {data:rows,error}=await adminDb.from('profiles').select('id').ilike('display_name',escLike(nick)).limit(1);
    if(error) throw error;
    if(!rows?.length) return fail();
    const {data:u,error:uErr}=await adminDb.auth.admin.getUserById(rows[0].id);
    if(uErr||!u?.user?.email) return fail();
    const client=createClient(supabaseUrl,anonKey,{auth:{persistSession:false,autoRefreshToken:false}});
    const {data:s,error:sErr}=await client.auth.signInWithPassword({email:u.user.email,password});
    if(sErr||!s?.session) return fail();
    res.json({access_token:s.session.access_token,refresh_token:s.session.refresh_token});
  } catch(err) { console.error('nickname login failed',err); res.status(500).json({error:'เข้าสู่ระบบไม่สำเร็จ กรุณาลองอีกครั้ง'}); }
});

export default app;
