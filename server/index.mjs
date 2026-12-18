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
    if(buyerContact.length<3||buyerContact.length>100||/[\u0000-\u001f]/.test(buyerContact)) return res.status(400).json({error:'กรุณากรอกช่องทางติดต่อ 3-100 ตัวอักษร'});
    const {data:profile,error:profileError}=await adminDb.from('profiles').select('role').eq('id',req.user.id).single();
    if(profileError||!profile||profile.role==='admin') return res.status(403).json({error:'Customer account required.'});
    const {data:product,error:productError}=await adminDb.from('products').select('id,name,price_satang,status').eq('id',productId).single();
    if(productError||!product||product.status!=='active') return res.status(409).json({error:'สินค้านี้ไม่พร้อมขายหรือถูกจองแล้ว'});
    const {data:open,error:openError}=await adminDb.from('orders').select('id').eq('buyer_id',req.user.id).in('status',['reserved','negotiating','processing']).limit(1);
    if(openError) throw openError;
    // Claim first; only one request can change active -> reserved.
    const {data:claimed,error:claimError}=await adminDb.from('products').update({status:'reserved',updated_at:nowIso()}).eq('id',productId).eq('status','active').select('id').maybeSingle();
    if(claimError) throw claimError;
    if(!claimed) return res.status(409).json({error:'สินค้านี้ถูกจองโดยลูกค้าคนอื่นแล้ว'});
    claimedProductId=productId;
    const orderNumber=`CR-${Date.now()}-${Math.random().toString(36).slice(2,7).toUpperCase()}`;
    const {data:order,error:orderError}=await adminDb.from('orders').insert({order_number:orderNumber,buyer_id:req.user.id,total_satang:Number(product.price_satang),status:'reserved',buyer_contact:buyerContact}).select('id').single();
    if(orderError) throw orderError;
    const {error:itemError}=await adminDb.from('order_items').insert({order_id:order.id,product_id:product.id,product_name:product.name,unit_price_satang:Number(product.price_satang),quantity:1});
    if(itemError) { await adminDb.from('orders').delete().eq('id',order.id); throw itemError; }
    res.status(201).json({orderNumber,orderId:order.id,status:'reserved',productName:product.name,price:Number(product.price_satang)/100});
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

export default app;
