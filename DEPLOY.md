# Crystal Ribbon — Vercel + Supabase + LINE

ระบบนี้ไม่มี Payment Gateway, PromptPay, QR, webhook หรือการเก็บเงินบนเว็บไซต์ ลูกค้าสั่งซื้อแล้วระบบจองสินค้าทันที จากนั้นเปิด LINE เพื่อคุยกับ Admin

## 1) Vercel
1. Push โฟลเดอร์โปรเจกต์นี้ขึ้น Git provider แล้ว Import Project ใน Vercel
2. Framework Preset: Other; Root Directory: `.`; Build Command: เว้นว่าง; Output Directory: เว้นว่าง; Install Command: `npm install`
3. Deploy หลังตั้ง Environment Variables ตามข้อ 3
4. API อยู่ที่ `/api/checkout/request`, `/api/orders/:id/status` และ `/api/health` (same-origin)

## 2) Supabase
1. เปิด SQL Editor ใน Supabase แล้วรันไฟล์ `supabase/schema.sql` ทั้งไฟล์
2. Authentication -> Providers -> Email เปิดใช้งานตามต้องการ
3. สร้างผู้ใช้ Admin ผ่านหน้าเว็บสมัครสมาชิกก่อน จากนั้นรัน SQL โดยแทนที่อีเมล:

```sql
update public.profiles p set role='admin'
from auth.users u where p.id=u.id and lower(u.email)=lower('YOUR_ADMIN_EMAIL');
```

4. Storage bucket `product-images` ถูกสร้างจาก schema; ตรวจสอบว่า bucket เป็น Public

## 3) Vercel Environment Variables
เพิ่มค่าต่อไปนี้ใน Project Settings -> Environment Variables (Production, Preview ตามต้องการ):
- `SUPABASE_URL` — Project URL
- `SUPABASE_ANON_KEY` — publishable/anon key
- `SUPABASE_SERVICE_ROLE_KEY` — service_role secret (เฉพาะฝั่ง Vercel server, ห้ามใส่ใน config.js)

จากนั้น Redeploy เพื่อให้ตัวแปรมีผล

## 4) ตั้งค่าร้าน
- หน้าเว็บอ่าน `config.js` ที่ root; ค่าหน้าเว็บเป็น public URL + publishable/anon key เท่านั้น
- `API_BASE` เว้นว่างเพื่อเรียก Vercel API ในโดเมนเดียวกัน
- LINE OA ปัจจุบันตั้งใน `index.html` ที่ `LINE_OA_ID='@753wdmqz'`; เปลี่ยนเป็น LINE Official Account ID ของร้านหากต้องการ
- ตั้งลิงก์/ช่องทางติดต่อเพิ่มเติมได้ใน Admin -> ตั้งค่าร้านค้า

## 5) วิธีซื้อขาย
1. ลูกค้าสมัคร/เข้าสู่ระบบ เลือกสินค้าที่พร้อมขาย กรอก LINE ID แล้วกดยืนยัน
2. Backend จองสินค้าแบบ conditional update `active -> reserved` เพื่อกันลูกค้าสองคนจองสินค้าชิ้นเดียวกัน
3. เว็บไซต์สร้างคำสั่งซื้อและเปิดปุ่มไป LINE พร้อมข้อความและเลขคำสั่งซื้อ (ลูกค้ากดส่งข้อความเอง)
4. Admin เปลี่ยนสถานะ: `reserved` -> `negotiating` -> `processing` -> `completed`
5. เมื่อ Admin ยกเลิก (`cancelled`) ระบบคืนสินค้าเป็น `active`; เมื่อส่งมอบ (`completed`) ระบบเปลี่ยนสินค้าเป็น `sold`

การจองไม่มีวันหมดอายุอัตโนมัติ เพราะลูกค้าต้องคุยกับ Admin ก่อน หากลูกค้าไม่ติดต่อ ให้ Admin ยกเลิกคำสั่งซื้อเพื่อคืนสินค้า

## 6) ตรวจสอบหลัง Deploy
- เปิด `/api/health` ต้องได้ JSON `ok: true` และ `payments: false`
- ทดสอบสมัคร/เข้าสู่ระบบและเพิ่มสินค้าจาก Admin
- ทดสอบสั่งซื้อด้วยบัญชีลูกค้า 2 บัญชี: บัญชีแรกจองสำเร็จ บัญชีที่สองต้องจองสินค้าชิ้นเดียวกันไม่ได้
- ตรวจว่าไม่มีหน้าจอ QR หรือขั้นตอนชำระเงินบนเว็บ

## หมายเหตุความปลอดภัย
- ห้ามใส่ service_role key ใน `config.js`, HTML หรือ Git
- ห้ามส่งรหัสผ่าน/ข้อมูลล็อกอินเกมในช่องรายละเอียดหรือข้อความอัตโนมัติ; ส่งมอบข้อมูลบัญชีผ่านช่องทางส่วนตัวหลังตรวจสอบผู้ซื้อ
