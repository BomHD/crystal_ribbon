/* Crystal Ribbon v3.1 — Supabase store, LINE checkout, no online payments */
const ADMIN=document.body.dataset.page==='admin';
const KEY='crystal_ribbon_v3_demo';
const CFG=window.CR_CONFIG||{};
const LIVE=!!(CFG.SUPABASE_URL&&CFG.SUPABASE_ANON_KEY);
const SUPABASE_JS='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/dist/umd/supabase.js';
let sb=null;const live={me:null};
const seed={users:[],session:null,products:[
{id:'p1',name:'ตัวอย่างไอดี Crystal 01',game:'เกมตัวอย่าง',price:1500,status:'active',art:'🧙',tone:'',details:'ตัวอย่างสินค้าเท่านั้น กรุณาแก้ไขข้อมูลและรูปภาพจริงผ่านแผงควบคุม Admin',image:'',created:Date.now()-3000},
{id:'p2',name:'ตัวอย่างไอดี Crystal 02',game:'เกมตัวอย่าง',price:890,status:'active',art:'⚔️',tone:'blue',details:'ตัวอย่างสินค้าเท่านั้น กรุณาแก้ไขข้อมูลและรูปภาพจริงผ่านแผงควบคุม Admin',image:'',created:Date.now()-2000},
{id:'p3',name:'ตัวอย่างไอดี Crystal 03',game:'เกมตัวอย่าง',price:2500,status:'sold',art:'🌙',tone:'rose',details:'ตัวอย่างสินค้าเท่านั้น กรุณาแก้ไขข้อมูลและรูปภาพจริงผ่านแผงควบคุม Admin',image:'',created:Date.now()-1000}
],orders:[],settings:{name:'Crystal Ribbon',game:'',contact:''}};
let db=LIVE?{users:[],session:null,products:[],orders:[],settings:{name:'Crystal Ribbon',game:'',contact:''}}:load();
function load(){try{return {...structuredClone(seed),...JSON.parse(localStorage.getItem(KEY)||'{}')}}catch(e){return structuredClone(seed)}}
function save(){if(LIVE)return;try{localStorage.setItem(KEY,JSON.stringify(db))}catch(e){toast('พื้นที่จัดเก็บเต็ม ลองใช้รูปที่เล็กลง')}}

/* ---------- ตัวช่วยทั่วไป ---------- */
function esc(s=''){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function money(n){return '฿'+Number(n).toLocaleString('th-TH')}
/* ราคาลด: ใช้เมื่อมีราคาลดและต่ำกว่าราคาปกติ (Admin ลบช่องราคาลดเพื่อปิดโปร) */
function priceNow(p){const s=p&&p.sale!=null?Number(p.sale):0;return(s>0&&s<Number(p.price))?s:Number(p?.price||0)}
function priceHtml(p){const n=priceNow(p);return n<Number(p.price)?`<s class="was">${money(p.price)}</s>${money(n)}`:money(p.price)}
function priceInline(p){const n=priceNow(p);return n<Number(p.price)?`<s style="color:var(--muted);font-weight:500">${money(p.price)}</s> ${money(n)}`:money(p.price)}
function current(){return LIVE?live.me:(db.session?db.users.find(u=>u.id===db.session):null)}
function isAdmin(){return current()?.role==='admin'}
function toast(t){let el=document.querySelector('#toast');el.textContent=t;el.classList.add('show');setTimeout(()=>el.classList.remove('show'),2400)}
function showModal(html,ey='CRYSTAL RIBBON'){document.querySelector('#modalEyebrow').textContent=ey;document.querySelector('#modalContent').innerHTML=html;document.querySelector('#modalbg').classList.add('show')}
let payTimer=null,payPoll=null;
function stopPay(){clearInterval(payTimer);clearInterval(payPoll);payTimer=payPoll=null}
function zoomImage(b){const d=document.createElement('div');d.className='zoombg';
  d.innerHTML='<img alt="รูปสินค้าขนาดใหญ่"><button type="button" class="close zoomclose">ปิด ✕</button>';
  const img=d.querySelector('img');img.src=b.parentElement.querySelector('img').src;
  img.onclick=()=>{d.classList.toggle('big');d.scrollLeft=(d.scrollWidth-d.clientWidth)/2};
  d.querySelector('button').onclick=()=>d.remove();document.body.appendChild(d)}
function closeModal(){stopPay();document.querySelector('#modalbg').classList.remove('show')}
const stText=s=>({active:T('stActive'),reserved:T('stReserved'),sold:T('stSold'),hidden:'ซ่อน'}[s]||s);
const orderStatus={reserved:'จองแล้ว · รอติดต่อ',negotiating:'กำลังคุยรายละเอียด',processing:'กำลังดำเนินการ',completed:'ส่งมอบแล้ว',cancelled:'ยกเลิก'};
const stLabel=s=>orderStatus[s]||s;
const shopContact=()=>db.settings.contact?` หรือติดต่อร้านได้ที่ ${esc(db.settings.contact)}`:'';

/* ---------- เริ่มระบบ ---------- */
function loadError(t){const el=document.querySelector(ADMIN?'#gate':'#products');el.hidden=false;if(!ADMIN)document.querySelector('#market').hidden=false;el.innerHTML='<div class="empty">'+t+'</div>'}
function init(){
  if(LIVE){
    if(ADMIN)document.querySelector('#demoResetBox').hidden=true;
    loadError(ADMIN?'กำลังตรวจสอบสิทธิ์…':'กำลังโหลดสินค้า…');
    loadScript(SUPABASE_JS).then(liveBoot).catch(()=>loadError('โหลดข้อมูลไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่อีกครั้ง'));
    return;
  }
  document.querySelector('#modeBanner').hidden=false;
  fillSettingsForm();updateNav();render();
}
function loadScript(src){return new Promise((ok,fail)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=fail;document.head.appendChild(s)})}
function fillSettingsForm(){applyContent();if(!ADMIN)return;document.querySelector('#storeName').value=db.settings.name||'Crystal Ribbon';document.querySelector('#mainGame').value=db.settings.game||'';document.querySelector('#contact').value=db.settings.contact||''}
function toggleMenu(){const m=document.querySelector('#navMenu'),b=document.querySelector('#menuBtn'),o=m.classList.toggle('open');b.setAttribute('aria-expanded',String(o))}
document.addEventListener('click',e=>{const m=document.querySelector('#navMenu');if(!m||!m.classList.contains('open')||e.target.closest('#menuBtn'))return;m.classList.remove('open');document.querySelector('#menuBtn').setAttribute('aria-expanded','false')});
function updateNav(){if(ADMIN){gate();return}let u=current();document.querySelector('#navMenu').classList.toggle('in',!!u);document.querySelector('#who').textContent=u?u.name+(u.role==='admin'?' · Admin':''):'';document.querySelector('#authBtn').textContent=u?'ออกจากระบบ':'เข้าสู่ระบบ';document.querySelector('#authBtn').onclick=u?logout:openAuth;document.querySelector('#adminBtn').hidden=!isAdmin();document.querySelector('#ordersBtn').hidden=true}

/* ---------- หน้าร้าน ---------- */
const productCard=p=>`<article class="product${p.status==='sold'?' is-sold':''}"><div class="art" onclick="productDetail('${p.id}')">${p.image?`<img src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy">`:esc(p.art||'💎')}<span class="status ${esc(p.status)}">${stText(p.status)}</span></div><div class="pbody"><div class="meta">${esc(p.game)}</div><div class="pname">${esc(p.name)}</div><div class="price">${priceHtml(p)}</div><button class="view" onclick="productDetail('${p.id}')">${esc(T('btnView'))}</button></div></article>`;
function fillGames(){const el=document.querySelector('#game'),cur=el.value,games=[...new Set(db.products.filter(p=>p.status!=='hidden').map(p=>(p.game||'').trim()))].filter(Boolean).sort((a,b)=>a.localeCompare(b,'th'));
  el.innerHTML='<option value="">ทุกเกม</option>'+games.map(g=>`<option value="${esc(g)}">${esc(g)}</option>`).join('');el.value=games.includes(cur)?cur:''}
function render(){if(ADMIN){if(isAdmin()){renderAdminProducts();renderAdminOrders()}return}
  fillGames();
  const q=document.querySelector('#search').value.toLowerCase(),sort=document.querySelector('#sort').value,f=document.querySelector('#filter').value,game=document.querySelector('#game').value;
  const minV=document.querySelector('#minPrice').value,maxV=document.querySelector('#maxPrice').value,min=minV===''?0:Number(minV),max=maxV===''?Infinity:Number(maxV);
  const list=db.products.filter(p=>p.status!=='hidden'&&(!game||(p.game||'').trim()===game)&&priceNow(p)>=min&&priceNow(p)<=max&&[p.name,p.game,p.details].join(' ').toLowerCase().includes(q));
  if(sort==='low')list.sort((a,b)=>priceNow(a)-priceNow(b));else if(sort==='high')list.sort((a,b)=>priceNow(b)-priceNow(a));else list.sort((a,b)=>b.created-a.created);
  const forSale=list.filter(p=>p.status!=='sold'&&(f==='all'||p.status===f)),sold=list.filter(p=>p.status==='sold');
  const listed=db.products.some(p=>p.status!=='hidden'),filtering=!!(q||game||minV||maxV||f!=='all'),n=[game,minV,maxV,f!=='all',sort!=='new'].filter(Boolean).length;
  document.querySelector('#market').hidden=!listed;document.querySelector('#shopBtn').hidden=!listed;
  document.querySelector('#filterBtn').textContent='ตัวกรอง'+(n?' ('+n+')':'');
  document.querySelector('#products').innerHTML=forSale.length?forSale.map(productCard).join(''):(filtering&&!sold.length?'<div class="empty">ไม่พบสินค้าที่ตรงกับการค้นหา</div>':'');
  document.querySelector('#soldSection').hidden=!sold.length;
  document.querySelector('#soldProducts').innerHTML=sold.map(productCard).join('');}
function productDetail(id){let p=db.products.find(x=>x.id===id);if(!p)return;
  showModal(`<div class="modalimg">${p.image?`<img src="${esc(p.image)}"><button type="button" class="zoombtn" onclick="zoomImage(this)">⤢ ขยายรูป</button>`:esc(p.art||'💎')}</div><h3>${esc(p.name)}</h3><p><b>เกม:</b> ${esc(p.game)}<br><b>รายละเอียด:</b><br>${esc(p.details||'-').replace(/\n/g,'<br>')}<br><b>สถานะ:</b> ${stText(p.status)}</p><div class="modalprice">${priceHtml(p)}</div><button class="btn primary" style="width:100%" ${p.status!=='active'?'disabled':''} onclick="placeOrder('${p.id}')">${p.status==='active'?esc(T('btnBuy')):(p.status==='reserved'?'มีคนจองสินค้านี้อยู่':'สินค้าขายแล้ว')}</button>`,'PRODUCT DETAILS')}

/* ---------- สมัคร / เข้าสู่ระบบ ---------- */
const loginForm=()=>`<form class="formstack" onsubmit="login(event)"><div><label>อีเมลหรือชื่อเล่น</label><input class="field" type="text" id="authEmail" autocapitalize="none" autocomplete="username" required></div><div><label>รหัสผ่าน</label><input class="field" type="password" id="authPass" required></div><button class="btn primary">เข้าสู่ระบบ</button></form>`;
const registerForm=()=>`<form class="formstack" onsubmit="register(event)"><div><label>ชื่อเล่น</label><input class="field" id="regName" required minlength="2" maxlength="40" autocapitalize="none"></div><div><label>อีเมล</label><input class="field" type="email" id="regEmail" required></div><div><label>รหัสผ่าน (อย่างน้อย 8 ตัวอักษร)</label><input class="field" type="password" id="regPass" minlength="8" required></div><button class="btn primary">สมัครสมาชิก</button></form>`;
const setupForm=()=>`<form class="formstack" onsubmit="setupAdmin(event)"><div><label>ชื่อที่แสดง</label><input class="field" id="setName" required maxlength="40" value="Store Admin"></div><div><label>อีเมล Admin ทดลอง</label><input class="field" type="email" id="setEmail" required></div><div><label>รหัสผ่าน (อย่างน้อย 8 ตัวอักษร)</label><input class="field" type="password" id="setPass" minlength="8" required></div><button class="btn primary">สร้างบัญชี Admin ทดลอง</button></form><p class="help">ใช้ได้เฉพาะโหมดทดลองบนเครื่องนี้ ห้ามใช้รหัสผ่านจริง</p>`;
function openAuth(){
  const needAdmin=!LIVE&&!db.users.some(u=>u.role==='admin');
  const help=LIVE?'':'โหมดทดลอง: บัญชีถูกเก็บในเบราว์เซอร์เครื่องนี้เท่านั้น ห้ามใช้รหัสผ่านจริง';
  showModal(`<h3>เข้าสู่ระบบ / สมัครสมาชิก</h3><div class="tabs"><button class="tab active" onclick="authTab('login',this)">เข้าสู่ระบบ</button><button class="tab" onclick="authTab('register',this)">สมัครสมาชิก</button>${needAdmin?'<button class="tab" onclick="authTab(\'setup\',this)">ตั้ง Admin ทดลอง</button>':''}</div><div id="authPanel">${loginForm()}</div>${help?`<p class="help">${help}</p>`:''}`,'MEMBER ACCESS')}
function authTab(type,btn){document.querySelectorAll('#modalContent .tab').forEach(x=>x.classList.remove('active'));btn.classList.add('active');document.querySelector('#authPanel').innerHTML=type==='login'?loginForm():type==='register'?registerForm():setupForm()}
async function login(e){e.preventDefault();let email=document.querySelector('#authEmail').value.trim().toLowerCase(),pass=document.querySelector('#authPass').value;
  if(LIVE){
    if(email.includes('@')){const {error}=await sb.auth.signInWithPassword({email,password:pass});if(error){toast('อีเมลหรือรหัสผ่านไม่ถูกต้อง');return}}
    else{
      try{
        const r=await fetch((CFG.API_BASE||'').replace(/\/$/,'')+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({nickname:email,password:pass})});
        const j=await r.json().catch(()=>({}));
        if(!r.ok||!j.access_token||!j.refresh_token){toast(j.error||'ชื่อเล่นหรือรหัสผ่านไม่ถูกต้อง');return}
        const {error}=await sb.auth.setSession({access_token:j.access_token,refresh_token:j.refresh_token});
        if(error){toast('เข้าสู่ระบบไม่สำเร็จ');return}
      }catch(_e){toast('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้');return}
    }
    closeModal();await liveSync();toast('เข้าสู่ระบบสำเร็จ');return}
  let u=db.users.find(x=>x.email===email&&x.password===pass);if(!u){toast('อีเมลหรือรหัสผ่านไม่ถูกต้อง');return}db.session=u.id;save();closeModal();updateNav();toast('เข้าสู่ระบบสำเร็จ');}
function regErrMsg(m){m=String(m||'');
  if(/already (been )?registered/i.test(m))return 'อีเมลนี้สมัครสมาชิกไว้แล้ว';
  if(/password/i.test(m)&&/(least|short|weak|characters)/i.test(m))return 'รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร';
  if(/email/i.test(m)&&/(invalid|validate)/i.test(m))return 'รูปแบบอีเมลไม่ถูกต้อง';
  if(/(rate limit|too many|security purposes)/i.test(m))return 'ลองบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่';
  return 'สมัครสมาชิกไม่สำเร็จ กรุณาลองอีกครั้ง'}
async function register(e){e.preventDefault();let name=document.querySelector('#regName').value.trim(),email=document.querySelector('#regEmail').value.trim().toLowerCase(),pass=document.querySelector('#regPass').value;
  if(LIVE){
    if(!/^[\p{L}\p{M}\p{N} _.\-]{2,40}$/u.test(name)){toast('ชื่อเล่นต้องยาว 2-40 ตัว ใช้ได้เฉพาะตัวอักษร ตัวเลข ช่องว่าง และ _ . -');return}
    try{const c=await fetch((CFG.API_BASE||'').replace(/\/$/,'')+'/api/auth/check-nickname',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({nickname:name})});const cj=await c.json().catch(()=>({}));if(c.ok&&cj.available===false){toast('มีคนใช้ชื่อเล่นนี้แล้ว กรุณาเลือกชื่ออื่น');return}}catch(_e){}
    const {data,error}=await sb.auth.signUp({email,password:pass,options:{data:{display_name:name}}});if(error){console.error(error);toast(/database error/i.test(error.message)?'สมัครไม่สำเร็จ: ชื่อเล่นนี้อาจมีคนใช้แล้ว':regErrMsg(error.message));return}closeModal();if(!data.session){toast('สมัครแล้ว กรุณายืนยันอีเมลก่อนเข้าสู่ระบบ');return}await liveSync();toast('สมัครสมาชิกสำเร็จ');return}
  if(db.users.some(u=>u.email===email)){toast('อีเมลนี้ถูกใช้แล้ว');return}
  let u={id:'u'+Date.now(),name,email,password:pass,role:'customer'};db.users.push(u);db.session=u.id;save();closeModal();updateNav();toast('สมัครสมาชิกสำเร็จ');}
function setupAdmin(e){e.preventDefault();if(LIVE||db.users.some(u=>u.role==='admin')){toast('มี Admin อยู่แล้ว');return}
  let name=document.querySelector('#setName').value.trim(),email=document.querySelector('#setEmail').value.trim().toLowerCase(),pass=document.querySelector('#setPass').value;
  if(db.users.some(u=>u.email===email)){toast('อีเมลนี้ถูกใช้แล้ว');return}
  let u={id:'admin-'+Date.now(),name,email,password:pass,role:'admin'};db.users.push(u);db.session=u.id;save();closeModal();updateNav();toast('สร้าง Admin ทดลองแล้ว');}
async function logout(){if(LIVE){await sb.auth.signOut();live.me=null;db.orders=[];updateNav();render()}else{db.session=null;save();updateNav()}showStore();toast('ออกจากระบบแล้ว')}

/* ---------- สั่งซื้อ ---------- */
const LINE_OA_ID='@753wdmqz';
function placeOrder(id){let u=current();if(!u){closeModal();openAuth();toast('เข้าสู่ระบบก่อนสั่งซื้อ');return}
  let p=db.products.find(x=>x.id===id);if(!p||p.status!=='active')return;
  if(LIVE)liveCheckoutForm(p);else {toast('โหมดทดลองไม่สามารถจองสินค้าจริงได้ กรุณาตั้งค่า Supabase เพื่อเปิดร้าน');}
}
function liveCheckoutForm(p){
  showModal(`<h3>${esc(p.name)}</h3><p>ราคา <b>${priceInline(p)}</b></p><form class="formstack" onsubmit="liveCheckout(event,'${p.id}')"><button class="btn primary" id="checkoutBtn">ยืนยันสั่งซื้อและจองสินค้า</button></form><p class="help">เมื่อกดยืนยัน ระบบจะจองสินค้าให้ทันที จากนั้นเปิด LINE เพื่อคุยกับแอดมินและตกลงรายละเอียดการซื้อขาย</p>`,'CHECKOUT')}
async function liveCheckout(e,id){e.preventDefault();
  const btn=document.querySelector('#checkoutBtn');
  btn.disabled=true;
  try{
    const {data:{session}}=await sb.auth.getSession();
    if(!session){toast('กรุณาเข้าสู่ระบบใหม่');btn.disabled=false;return}
    const r=await fetch((CFG.API_BASE||'').replace(/\/$/,'')+'/api/checkout/request',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify({productId:id})});
    const j=await r.json().catch(()=>({}));
    if(!r.ok||!j.orderNumber){toast((j.error||'สั่งซื้อไม่สำเร็จ')+' (HTTP '+r.status+')');btn.disabled=false;await liveSync();return}
    const product=db.products.find(x=>x.id===id);
    const message=`สวัสดี สนใจสั่งซื้อไอดี ${product?.name||'สินค้า'}\nเลขคำสั่งซื้อ: ${j.orderNumber}\nราคา: ${money(j.price||priceNow(product)||0)}\nรบกวนแจ้งขั้นตอนการซื้อขายด้วย`;
    showModal(`<h3>จองสำเร็จ!</h3><p>เลขคำสั่งซื้อ <b>${esc(j.orderNumber)}</b></p><div class="alert">กดปุ่มด้านล่างเพื่อเปิด LINE แล้วส่งข้อความหาแอดมิน เพื่อคุยรายละเอียดต่อ</div><button class="btn primary" style="width:100%;margin-top:12px" onclick="openOrderLine('${encodeURIComponent(message)}')">เปิด LINE เพื่อคุยกับแอดมิน ↗</button>`,'RESERVED');
    await liveSync();
  }catch(err){console.error(err);toast('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ลองใหม่อีกครั้ง');btn.disabled=false}
}
function openOrderLine(encoded){window.open('https://line.me/R/oaMessage/'+encodeURIComponent(LINE_OA_ID)+'/?'+encoded,'_blank','noopener')}
/* ---------- คำสั่งซื้อของลูกค้า ---------- */
function showOrders(){if(!current()){openAuth();return}if(isAdmin()){location.href='admin.html#orders';return}document.querySelector('#store').classList.add('hidden');document.querySelector('#customerOrders').classList.remove('hidden');renderMyOrders();if(LIVE)liveSync();window.scrollTo(0,0)}
function orderNote(o){
  if(!LIVE)return '';
  if(o.status==='reserved')return `<div class="alert">จองสินค้าแล้ว กรุณาติดต่อร้านผ่าน LINE เพื่อยืนยันรายละเอียดและตกลงซื้อขาย ${shopContact()}</div>`;
  if(o.status==='negotiating')return `<div class="alert">แอดมินกำลังคุยรายละเอียดกับคุณผ่าน LINE ${shopContact()}</div>`;
  if(o.status==='processing')return `<div class="alert">กำลังดำเนินการส่งมอบไอดี กรุณาติดตามข้อความจากร้าน ${shopContact()}</div>`;
  if(o.status==='completed')return `<div class="alert">ส่งมอบสินค้าเรียบร้อยแล้ว ขอบคุณที่ใช้บริการ Crystal Ribbon</div>`;
  if(o.status==='cancelled')return `<div class="alert">คำสั่งซื้อนี้ถูกยกเลิกแล้ว</div>`;
  return '';
}
function renderMyOrders(){let u=current(),list=db.orders.filter(o=>o.buyer===u?.id);
  document.querySelector('#myOrders').innerHTML=list.length?list.map(o=>`<div class="ordercard"><div class="profilebar"><b>คำสั่งซื้อ ${esc(o.id)}</b><span class="badge">${esc(stLabel(o.status))}</span></div>${o.items.map(i=>`<p>${esc(i.name)} — ${money(i.price)}</p>`).join('')}<p>ยอดรวม: <b style="color:var(--price)">${money(o.total)}</b></p><p>วันที่: ${new Date(o.created).toLocaleString('th-TH')}</p>${orderNote(o)}</div>`).join(''):'<div class="empty">ยังไม่มีคำสั่งซื้อ</div>'}
function showStore(){if(ADMIN)return;document.querySelector('#store').classList.remove('hidden');document.querySelector('#customerOrders').classList.add('hidden');window.scrollTo(0,0)}
/* ---------- โหมดใช้งานจริง: โหลดข้อมูลจาก Supabase ---------- */
async function liveBoot(){
  sb=window.supabase.createClient(CFG.SUPABASE_URL,CFG.SUPABASE_ANON_KEY);
  sb.auth.onAuthStateChange(evt=>{if(evt==='SIGNED_IN'||evt==='SIGNED_OUT'||evt==='TOKEN_REFRESHED')setTimeout(liveSync,0)});
  await liveSync();
}
let syncing=false,syncAgain=false;
async function liveSync(){
  if(syncing){syncAgain=true;return}
  syncing=true;
  try{do{syncAgain=false;await liveLoad()}while(syncAgain)}
  catch(err){console.error(err);loadError('โหลดข้อมูลไม่สำเร็จ ลองรีเฟรชหน้านี้')}
  finally{syncing=false}
}
const mapProduct=r=>({id:r.id,name:r.name,game:r.game_name,details:r.description,price:Number(r.price_satang)/100,sale:r.sale_price_satang==null?null:Number(r.sale_price_satang)/100,status:r.status,art:r.attributes?.art||'💎',tone:'',imagePath:r.image_path||'',image:r.image_path?sb.storage.from('product-images').getPublicUrl(r.image_path).data.publicUrl:'',created:Date.parse(r.created_at)});
const mapOrder=o=>({id:o.order_number,uuid:o.id,buyer:o.buyer_id,buyerName:o.profiles?.display_name,buyerContact:o.buyer_contact||'',items:(o.order_items||[]).map(i=>({name:i.product_name,price:Number(i.unit_price_satang)/100})),total:Number(o.total_satang)/100,status:o.status,created:Date.parse(o.created_at)});
let liveRetries=0;
async function liveLoad(){
  const {data:{session},error:sessErr}=await sb.auth.getSession();
  const prevMe=live.me;let transient=false;
  live.me=null;
  if(session){
    const pr=await sb.from('profiles').select('display_name,role').eq('id',session.user.id).maybeSingle();
    if(pr.error){transient=true;live.me=prevMe&&prevMe.id===session.user.id?prevMe:{id:session.user.id,email:session.user.email,name:session.user.email,role:'customer'}}
    else live.me={id:session.user.id,email:session.user.email,name:pr.data?.display_name||session.user.email,role:pr.data?.role||'customer'};
  }else if(sessErr){transient=true;live.me=prevMe}
  const prod=await sb.from('products').select('*').order('created_at',{ascending:false});
  if(prod.error)throw prod.error;
  db.products=prod.data.map(mapProduct);
  const st=await sb.from('store_settings').select('store_name,main_game,contact,site_content').maybeSingle();
  if(st.data)db.settings={name:st.data.store_name,game:st.data.main_game,contact:st.data.contact,content:st.data.site_content||{}};
  db.orders=[];
  if(live.me){
    const ord=await sb.from('orders').select('id,order_number,buyer_id,buyer_contact,status,total_satang,created_at,order_items(product_name,unit_price_satang),profiles(display_name)').order('created_at',{ascending:false}).limit(200);
    if(!ord.error)db.orders=ord.data.map(mapOrder);
  }
  fillSettingsForm();updateNav();render();
  await loadReviews();
  if(!ADMIN&&live.me&&!isAdmin()&&!document.querySelector('#customerOrders').classList.contains('hidden'))renderMyOrders();
  if(transient&&liveRetries<3){liveRetries++;setTimeout(liveSync,4000)}else if(!transient)liveRetries=0;
}
/* ---------- รีวิว (โหมดใช้งานจริง) ---------- */
let myReviews=[],allReviews=[],hasRating=false;
const stars=n=>n?`<span class="stars" aria-label="${n} จาก 5 ดาว">${'★'.repeat(n)}${'☆'.repeat(5-n)}</span>`:'';
const reviewItem=r=>`<div class="review"><b>${esc(r.masked_name)}</b> ${stars(r.rating)}<p>${esc(r.body)}</p><small>${new Date(r.created_at).toLocaleDateString('th-TH')}</small></div>`;
function renderReviews(){const n=Number(allReviews[0]?.total??allReviews.length),avg=Number(allReviews[0]?.average||0);
  document.querySelector('#reviewSection').hidden=false;
  document.querySelector('#reviewSummary').innerHTML=n?(avg?`<b>${avg.toFixed(1)}</b> <span class="stars">★</span> · `:'')+n+' รีวิว':'ยังไม่มีรีวิว';
  document.querySelector('#reviewList').innerHTML=allReviews.slice(0,3).map(reviewItem).join('');
  document.querySelector('#allReviewsBtn').hidden=!n}
function showAllReviews(){showModal('<h3>รีวิวทั้งหมด</h3>'+allReviews.map(reviewItem).join(''),'REVIEWS')}
async function loadReviews(){
  let pub=await sb.rpc('public_reviews_rated');hasRating=!pub.error;
  if(pub.error)pub=await sb.rpc('public_reviews');
  if(pub.error)console.error(pub.error);else{allReviews=pub.data;if(!ADMIN)renderReviews()}
  myReviews=[];
  if(live.me){const r=await sb.from('reviews').select('*,profiles(display_name)').order('created_at',{ascending:false});if(!r.error)myReviews=r.data}
  if(ADMIN)document.querySelector('#adminReviews').innerHTML=isAdmin()&&myReviews.length?myReviews.map(r=>`<div class="orderrow"><div class="grow"><b>${esc(r.profiles?.display_name||'ลูกค้า')} · ${r.approved?'แสดงอยู่':'รออนุมัติ'}</b><small style="display:block;overflow-wrap:anywhere">${esc(r.body)}</small></div><button class="btn small" onclick="setReview('${r.id}',${!r.approved})">${r.approved?'ซ่อน':'อนุมัติ'}</button></div>`).join(''):'<div class="empty">ยังไม่มีรีวิว</div>';
}
function openReviewForm(){
  if(!current()){openAuth();toast('เข้าสู่ระบบก่อนเขียนรีวิว');return}
  const list=db.orders.filter(o=>o.buyer===live.me.id&&o.status==='completed'&&!myReviews.some(r=>r.order_id===o.uuid));
  if(!list.length){toast('รีวิวได้เมื่อได้รับสินค้าแล้ว คำสั่งซื้อละ 1 ครั้ง');return}
  showModal(`<h3>เขียนรีวิว</h3><form class="formstack" onsubmit="submitReview(event)"><div><label>คำสั่งซื้อ</label><select class="field" id="reviewOrder">${list.map(o=>`<option value="${o.uuid}">${esc(o.items.map(i=>i.name).join(', '))} (${esc(o.id)})</option>`).join('')}</select></div>${hasRating?'<div><label>คะแนน</label><select class="field" id="reviewRating" required><option value="">เลือกคะแนน</option>'+[5,4,3,2,1].map(i=>`<option value="${i}">${'★'.repeat(i)} (${i})</option>`).join('')+'</select></div>':''}<div><label>ข้อความ (5-500 ตัวอักษร)</label><textarea class="field textarea" id="reviewBody" minlength="5" maxlength="500" required></textarea></div><button class="btn primary">ส่งรีวิว</button></form><p class="help">รีวิวจะแสดงหลัง Admin อนุมัติ และชื่อของคุณจะถูกปิดบางส่วน</p>`,'REVIEW')}
async function submitReview(e){e.preventDefault();
  const body=document.querySelector('#reviewBody').value.trim();
  if(body.length<5){toast('ข้อความต้องยาวอย่างน้อย 5 ตัวอักษร');return}
  const args={p_order_id:document.querySelector('#reviewOrder').value,p_body:body};
  if(hasRating)args.p_rating=Number(document.querySelector('#reviewRating').value);
  const {error}=await sb.rpc('submit_review',args);
  if(error){console.error(error);toast('ส่งรีวิวไม่สำเร็จ');return}
  closeModal();await loadReviews();toast('ส่งรีวิวแล้ว รอ Admin อนุมัติ')}
/* ---------- ข้อความและสีที่ Admin แก้ได้ ----------
   ลำดับความสำคัญ: ที่ Admin บันทึกในแผง > ไฟล์ content.js > ค่าเริ่มต้นด้านล่าง */
const TEXTS=[["brand", "แถบบน", "ชื่อแบรนด์ (มุมซ้ายบน)", "CRYSTAL RIBBON"], ["navHome", "แถบบน", "เมนู: หน้าแรก", "หน้าแรก"], ["navMarket", "แถบบน", "เมนู: ตลาดไอดี", "ตลาดไอดี"], ["heroT1", "หน้าแรก (Hero)", "หัวข้อใหญ่ บรรทัดที่ 1", "ค้นหาไอดีที่ใช่"], ["heroT2", "หน้าแรก (Hero)", "หัวข้อใหญ่ บรรทัดที่ 2 (ตัวไล่สี)", "ในโลกของคุณ"], ["heroDesc", "หน้าแรก (Hero)", "คำอธิบายใต้หัวข้อ", "ร้านค้าไอดีเกมโดย Crystal Ribbon คัดรายการโดยเจ้าของร้าน พร้อมรายละเอียดสินค้าและสถานะที่ชัดเจน"], ["heroBtn", "หน้าแรก (Hero)", "ปุ่มหลัก", "เลือกชมสินค้า ↗"], ["marketTitle", "ส่วนสินค้า", "หัวข้อ", "ไอดีเกมทั้งหมด"], ["footName", "ท้ายเว็บ", "ชื่อร้าน", "✦ CRYSTAL RIBBON"], ["footTag", "ท้ายเว็บ", "คำอธิบายใต้ชื่อร้าน", "Official Game Account Store"], ["footCopy", "ท้ายเว็บ", "ลิขสิทธิ์", "© 2026 Crystal Ribbon"], ["footNote", "ท้ายเว็บ", "ข้อความเงื่อนไข", "ซื้อขายเฉพาะเกมและบัญชีที่อนุญาตตามเงื่อนไขผู้ให้บริการเกม"], ["btnView", "ปุ่ม/สถานะสินค้า", "ปุ่มบนการ์ดสินค้า", "ดูรายละเอียด"], ["btnBuy", "ปุ่ม/สถานะสินค้า", "ปุ่มสั่งซื้อ", "สั่งซื้อรายการนี้"], ["stActive", "ปุ่ม/สถานะสินค้า", "สถานะ: พร้อมขาย", "พร้อมขาย"], ["stReserved", "ปุ่ม/สถานะสินค้า", "สถานะ: ถูกจอง", "ถูกจอง"], ["stSold", "ปุ่ม/สถานะสินค้า", "สถานะ: ขายแล้ว", "ขายแล้ว"]];
const COLORS=[["bg", "สีพื้นหลังเว็บ", "#0b0a12"], ["panel", "สีการ์ด/กล่อง", "#14121e"], ["panel2", "สีการ์ด (เข้มอ่อนกว่า)", "#1c1929"], ["line", "สีเส้นขอบ", "#302a42"], ["text", "สีตัวอักษรหลัก", "#f7f3ff"], ["muted", "สีตัวอักษรรอง", "#aaa2bd"], ["accent1", "สีปุ่มหลัก (ต้น)", "#9c74ef"], ["accent2", "สีปุ่มหลัก (ปลาย)", "#e1a2e5"], ["pink", "สีหัวข้อเล็ก/ไฮไลต์", "#f3a6dc"], ["heroA", "สีหัวข้อใหญ่ ตัวไล่สี (ต้น)", "#c9b4ff"], ["heroB", "สีหัวข้อใหญ่ ตัวไล่สี (ปลาย)", "#f3a6dc"], ["mint", "สีสถานะ \"พร้อมขาย\"", "#8ce2c7"], ["price", "สีราคา", "#c9b4ff"], ["glow", "สีแสงเรืองพื้นหลัง", "#39265b"]];
const FILEC=window.CR_CONTENT||{};
const baseT=()=>Object.fromEntries(TEXTS.map(([k,,,d])=>[k,(FILEC.texts||{})[k]??d]));
const baseC=()=>Object.fromEntries(COLORS.map(([k,,d])=>[k,(FILEC.colors||{})[k]??d]));
const HEX=/^#[0-9a-f]{6}$/i;
function eff(){const c=db.settings.content||{};return{texts:{...baseT(),...(c.texts||{})},colors:{...baseC(),...(c.colors||{})}}}
function T(k){return eff().texts[k]??''}
function applyContent(e=eff()){document.querySelectorAll('[data-t]').forEach(el=>{const v=e.texts[el.dataset.t];if(v!=null)el.textContent=v});
  Object.entries(e.colors).forEach(([k,v])=>{if(HEX.test(v))document.documentElement.style.setProperty('--'+k,v)})}
if(!ADMIN)['search','game','minPrice','maxPrice','sort','filter'].forEach(id=>document.getElementById(id).addEventListener(['search','minPrice','maxPrice'].includes(id)?'input':'change',render));
function toggleFilters(b){const p=document.querySelector('#filters');p.hidden=!p.hidden;b.setAttribute('aria-expanded',String(!p.hidden))}
document.addEventListener('DOMContentLoaded',()=>{applyContent();init()});
