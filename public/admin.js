function adminTab(id,btn){if(!isAdmin())return;btn=btn||document.querySelector('[data-tab="'+id+'"]');document.querySelectorAll('.admintab').forEach(x=>x.classList.add('hidden'));document.querySelector('#'+id).classList.remove('hidden');document.querySelectorAll('.tab[data-tab]').forEach(x=>x.classList.remove('active'));if(btn)btn.classList.add('active');if(id==='contentTab')renderContentEditor();renderAdminProducts();renderAdminOrders()}

/* ---------- Admin: สินค้า ---------- */
function renderAdminProducts(){let el=document.querySelector('#adminProducts');if(!el)return;
  el.innerHTML=db.products.length?db.products.slice().sort((a,b)=>b.created-a.created).map(p=>`<div class="itemrow"><div class="thumb">${p.image?`<img src="${esc(p.image)}">`:esc(p.art||'💎')}</div><div class="grow"><b>${esc(p.name)}</b><small>${priceInline(p)} · ${stText(p.status)}</small></div><div class="actions"><button class="btn small" onclick="editProduct('${p.id}')">แก้ไข</button><button class="btn small danger" onclick="deleteProduct('${p.id}')">ลบ</button></div></div>`).join(''):'<div class="empty">ยังไม่มีสินค้า</div>'}
let pendingImage='',pendingFile=null;
document.querySelector('#pimage').addEventListener('change',e=>{let file=e.target.files[0];if(!file){pendingImage='';pendingFile=null;return}
  if(file.size>8*1024*1024){e.target.value='';pendingImage='';pendingFile=null;toast('รูปต้องมีขนาดไม่เกิน 8 MB');return}
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)){e.target.value='';pendingImage='';pendingFile=null;toast('รูปต้องเป็น JPG / PNG / WebP');return}
  if(LIVE){pendingFile=file;pendingImage='';document.querySelector('#imageHint').textContent='เลือกรูปแล้ว: '+file.name;return}
  let reader=new FileReader();reader.onload=()=>{pendingImage=reader.result;document.querySelector('#imageHint').textContent='เลือกรูปแล้ว: '+file.name};reader.readAsDataURL(file)});
function editProduct(id){let p=db.products.find(x=>x.id===id);if(!p)return;
  if(p.status==='reserved'){toast('มีลูกค้าจองสินค้านี้อยู่ จึงแก้ไขไม่ได้ จนกว่าจะยกเลิกหรือปิดคำสั่งซื้อ');return}
  document.querySelector('#editId').value=p.id;document.querySelector('#pname').value=p.name;document.querySelector('#pgame').value=p.game;document.querySelector('#pprice').value=p.price;document.querySelector('#psale').value=p.sale!=null?p.sale:'';document.querySelector('#pstatus').value=p.status;document.querySelector('#pdetails').value=p.details;pendingImage='';pendingFile=null;document.querySelector('#pimage').value='';document.querySelector('#imageHint').textContent=p.image?'มีรูปเดิมแล้ว (เลือกไฟล์ใหม่เพื่อแทนที่)':'ไม่เลือกรูปภาพจะแสดงไอคอนเริ่มต้น';document.querySelector('#productFormTitle').textContent='แก้ไขสินค้า';showPreview(p.image);showProductForm(true)}
function showPreview(src){const i=document.querySelector('#imagePreview');i.hidden=!src;if(src)i.src=src;else i.removeAttribute('src')}
function showProductForm(on){document.querySelector('#productPanel').hidden=!on;document.querySelector('#addBtn').hidden=on;if(on)document.querySelector('#productPanel').scrollIntoView({behavior:'smooth'})}
function openProductForm(){resetProductForm();const last=db.products.slice().sort((a,b)=>b.created-a.created)[0];if(last)document.querySelector('#pgame').value=last.game;showProductForm(true)}
document.querySelector('#pimage').addEventListener('change',e=>{const f=e.target.files[0];showPreview(f?URL.createObjectURL(f):'')});
function resetProductForm(){showProductForm(false);showPreview('');document.querySelector('#productForm').reset();document.querySelector('#editId').value='';pendingImage='';pendingFile=null;document.querySelector('#productFormTitle').textContent='เพิ่มสินค้าใหม่';document.querySelector('#imageHint').textContent='ไม่เลือกรูปภาพจะแสดงไอคอนเริ่มต้น'}
async function deleteProduct(id){if(!isAdmin()||!confirm('ยืนยันลบสินค้านี้?'))return;
  if(LIVE){const p=db.products.find(x=>x.id===id);
    if(p?.status==='reserved'){toast('มีลูกค้าจองสินค้านี้อยู่ จึงลบไม่ได้ จนกว่าจะปิดคำสั่งซื้อ');return}
    const {error}=await sb.from('products').delete().eq('id',id);if(error){toast('ลบสินค้าไม่สำเร็จ');return}
    if(p?.imagePath)await sb.storage.from('product-images').remove([p.imagePath]);
    await liveSync();toast('ลบสินค้าแล้ว');return}
  db.products=db.products.filter(p=>p.id!==id);save();render();toast('ลบสินค้าแล้ว')}
document.querySelector('#productForm').addEventListener('submit',async e=>{e.preventDefault();if(!isAdmin())return;
  let id=document.querySelector('#editId').value,old=db.products.find(p=>p.id===id);
  let p={id:id||'p'+Date.now(),name:document.querySelector('#pname').value.trim(),game:document.querySelector('#pgame').value.trim(),price:Number(document.querySelector('#pprice').value),sale:(document.querySelector('#psale').value.trim()===''?null:Number(document.querySelector('#psale').value)),status:document.querySelector('#pstatus').value,art:old?.art||'💎',details:document.querySelector('#pdetails').value.trim(),image:pendingImage||(old?.image||''),created:old?.created||Date.now()};
  if(!p.name||!p.game||!Number.isFinite(p.price)||p.price<=0){toast('กรอกข้อมูลให้ครบและตรวจสอบราคา');return}
  if(p.sale!==null&&(!Number.isFinite(p.sale)||p.sale<=0||p.sale>=p.price)){toast('ราคาลดต้องมากกว่า 0 และต่ำกว่าราคาปกติ');return}
  if(LIVE)return liveSaveProduct(p,old);
  if(old)db.products=db.products.map(x=>x.id===id?p:x);else db.products.unshift(p);save();resetProductForm();render();toast(old?'แก้ไขสินค้าแล้ว':'เพิ่มสินค้าแล้ว')});
async function liveSaveProduct(p,old){
  if(old?.status==='reserved'){toast('มีลูกค้าจองสินค้านี้อยู่ จึงแก้ไขไม่ได้');return}
  let newPath=null;
  if(pendingFile){
    const ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[pendingFile.type];
    if(!ext){toast('ชนิดไฟล์ไม่รองรับ');return}
    newPath=crypto.randomUUID()+'.'+ext;
    const up=await sb.storage.from('product-images').upload(newPath,pendingFile,{contentType:pendingFile.type,cacheControl:'3600'});
    if(up.error){toast('อัปโหลดรูปไม่สำเร็จ');return}
  }
  const row={name:p.name,game_name:p.game,description:p.details,price_satang:Math.round(p.price*100),sale_price_satang:p.sale==null?null:Math.round(p.sale*100),status:p.status,attributes:{art:p.art},updated_at:new Date().toISOString()};
  if(newPath)row.image_path=newPath;
  const res=old?await sb.from('products').update(row).eq('id',old.id):await sb.from('products').insert({...row,created_by:live.me.id});
  if(res.error){if(newPath)await sb.storage.from('product-images').remove([newPath]);toast('บันทึกสินค้าไม่สำเร็จ');return}
  if(newPath&&old?.imagePath)await sb.storage.from('product-images').remove([old.imagePath]);
  resetProductForm();await liveSync();toast(old?'แก้ไขสินค้าแล้ว':'เพิ่มสินค้าแล้ว');
}

/* ---------- Admin: คำสั่งซื้อ / ตั้งค่า ---------- */
function liveStatusTool(o){
  const opts=o.status==='reserved'?['reserved','negotiating','processing','cancelled']:o.status==='negotiating'?['negotiating','processing','cancelled']:o.status==='processing'?['processing','completed','cancelled']:null;
  if(!opts)return `<span class="badge">${esc(stLabel(o.status))}</span>`;
  return `<select class="field" style="width:auto;padding:7px" onchange="setOrderStatus('${o.uuid}',this.value)">${opts.map(k=>`<option value="${k}" ${k===o.status?'selected':''}>${stLabel(k)}</option>`).join('')}</select>`;
}
function renderAdminOrders(){let el=document.querySelector('#adminOrders');if(!el)return;
  el.innerHTML=db.orders.length?db.orders.map(o=>{
    const name=LIVE?(o.buyerName||'ลูกค้า'):(db.users.find(x=>x.id===o.buyer)?.name||'ลูกค้า');
    const contact=LIVE&&o.buyerContact?` · ติดต่อ: ${esc(o.buyerContact)}`:'';
    const warn='';
    const tool=LIVE?liveStatusTool(o):`<select class="field" style="width:auto;padding:7px" onchange="setOrderStatus('${o.id}',this.value)">${Object.entries(orderStatus).map(([k,v])=>`<option value="${k}" ${k===o.status?'selected':''}>${v}</option>`).join('')}</select>`;
    return `<div class="orderrow"><div class="grow"><b>${esc(o.id)} · ${esc(name)}</b><small>${o.items.map(i=>esc(i.name)).join(', ')} · ${money(o.total)} · ${new Date(o.created).toLocaleString('th-TH')}${contact}</small>${warn}</div><div class="order-tools">${tool}</div></div>`}).join(''):'<div class="empty">ยังไม่มีคำสั่งซื้อ</div>'}
async function setOrderStatus(id,status){if(!isAdmin())return;let o=db.orders.find(x=>x.id===id||x.uuid===id);if(!o)return;
  if(LIVE){try{const {data:{session}}=await sb.auth.getSession();const r=await fetch((CFG.API_BASE||'').replace(/\/$/,'')+'/api/orders/'+encodeURIComponent(o.uuid)+'/status',{method:'PATCH',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify({status})});const j=await r.json().catch(()=>({}));if(!r.ok){toast(j.error||'อัปเดตสถานะไม่สำเร็จ');await liveSync();return}await liveSync();toast('อัปเดตสถานะคำสั่งซื้อแล้ว');}catch(e){toast('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้')}return}
  o.status=status;save();renderAdminOrders();toast('อัปเดตสถานะคำสั่งซื้อแล้ว')}
document.querySelector('#settingsForm').addEventListener('submit',async e=>{e.preventDefault();if(!isAdmin())return;
  const s={contact:document.querySelector('#contact').value.trim()};
  if(LIVE){const {error}=await sb.from('store_settings').update({contact:s.contact,updated_at:new Date().toISOString()}).eq('id',true);
    if(error){toast('บันทึกการตั้งค่าไม่สำเร็จ');return}await liveSync();toast('บันทึกการตั้งค่าร้านแล้ว');return}
  db.settings={...db.settings,...s};save();toast('บันทึกการตั้งค่าร้านแล้ว')});
function resetDemoData(){localStorage.removeItem(KEY);db=structuredClone(seed);init();toast('รีเซ็ตข้อมูลตัวอย่างแล้ว')}

async function setReview(id,approved){if(!isAdmin())return;
  const {error}=await sb.from('reviews').update({approved}).eq('id',id);
  if(error){toast('บันทึกไม่สำเร็จ');return}
  await loadReviews();toast(approved?'อนุมัติรีวิวแล้ว':'ซ่อนรีวิวแล้ว')}

function readEditor(){const c={texts:{},colors:{}},bt=baseT(),bc=baseC();
  TEXTS.forEach(([k])=>{const v=document.querySelector('[data-ck="'+k+'"]').value.trim();if(v&&v!==bt[k])c.texts[k]=v});
  COLORS.forEach(([k])=>{const v=document.querySelector('[data-cc="'+k+'"]').value;if(HEX.test(v)&&v.toLowerCase()!==bc[k].toLowerCase())c.colors[k]=v});return c}
function renderContentEditor(){const e=eff(),el=document.querySelector('#contentEditor');if(!el)return;let g='';
  const colors=COLORS.map(([k,l])=>`<label style="display:flex;align-items:center;gap:8px"><input type="color" data-cc="${k}" value="${esc(e.colors[k])}" style="width:42px;height:32px;padding:0;border:0;background:none"><span>${esc(l)}</span></label>`).join('');
  const texts=TEXTS.map(([k,grp,l])=>{let h='';if(grp!==g){g=grp;h=`<h3 style="margin:18px 0 8px;font-size:14px">${esc(grp)}</h3>`}
    const v=esc(e.texts[k]);return h+`<div><label>${esc(l)}</label>${v.length>60?`<textarea class="field textarea" style="min-height:60px" data-ck="${k}">${v}</textarea>`:`<input class="field" data-ck="${k}" value="${v}">`}</div>`}).join('');
  el.innerHTML=`<h3 style="font-size:14px">สี</h3><div class="formgrid" style="margin-bottom:6px">${colors}</div><div class="formstack">${texts}</div><div class="actions" style="margin-top:16px"><button class="btn primary" onclick="saveContent()">บันทึก</button><button class="btn" onclick="copyContentFile()">คัดลอกเป็น content.js</button><button class="btn danger" onclick="resetContent()">ล้างที่แก้ (กลับไปใช้ค่าจากไฟล์)</button></div>`;
  el.querySelectorAll('[data-cc]').forEach(i=>i.addEventListener('input',()=>document.documentElement.style.setProperty('--'+i.dataset.cc,i.value)))}
async function persistContent(c){if(LIVE){const {error}=await sb.from('store_settings').update({site_content:c,updated_at:new Date().toISOString()}).eq('id',true);if(error){toast('บันทึกไม่สำเร็จ กรุณาลองอีกครั้ง');return false}}
  db.settings={...db.settings,content:c};save();applyContent();render();return true}
async function saveContent(){if(!isAdmin())return;if(await persistContent(readEditor())){renderContentEditor();toast('บันทึกข้อความและสีแล้ว')}}
async function resetContent(){if(!isAdmin()||!confirm('ล้างทุกอย่างที่แก้ในแผงนี้ แล้วกลับไปใช้ค่าจาก content.js?'))return;if(await persistContent({texts:{},colors:{}})){renderContentEditor();toast('กลับไปใช้ค่าจากไฟล์แล้ว')}}
function copyContentFile(){const c=readEditor(),bt=baseT(),bc=baseC(),t={...bt,...c.texts},co={...bc,...c.colors};
  const src='// ข้อความและสีของเว็บ (สร้างจากแผง Admin) — แก้ค่าในเครื่องหมายคำพูดได้เลย แล้วอัปโหลดทับไฟล์เดิม\nwindow.CR_CONTENT = '+JSON.stringify({texts:t,colors:co},null,2)+';\n';
  (navigator.clipboard?navigator.clipboard.writeText(src):Promise.reject()).then(()=>toast('คัดลอกแล้ว วางทับไฟล์ content.js ได้เลย'),()=>{showModal('<h3>คัดลอกข้อความนี้ไปวางใน content.js</h3><textarea class="field textarea" style="min-height:260px" readonly onfocus="this.select()">'+esc(src)+'</textarea>','CONTENT.JS')})}

/* ---------- ด่านตรวจสิทธิ์ (สิทธิ์จริงบังคับที่ RLS และ API) ---------- */
function gate(){const ok=isAdmin(),u=current(),g=document.querySelector('#gate');
  document.querySelector('#adminArea').hidden=!ok;g.hidden=ok;
  if(!ok){closeAdminData();g.innerHTML=u?'<p>บัญชีนี้ไม่ใช่เจ้าของร้าน</p><button class="btn" onclick="logout()">ออกจากระบบ</button>':'<p>เข้าสู่ระบบด้วยบัญชีเจ้าของร้าน</p><button class="btn primary" onclick="openAuth()">เข้าสู่ระบบ</button>';return}
  renderAdminProducts();renderAdminOrders();
  if(location.hash==='#orders'){history.replaceState(null,'',location.pathname);adminTab('ordersTab')}}
function closeAdminData(){['#adminProducts','#adminOrders','#adminReviews','#contentEditor'].forEach(q=>document.querySelector(q).innerHTML='')}
