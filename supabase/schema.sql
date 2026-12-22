-- Crystal Ribbon v3: Supabase/PostgreSQL production foundation
-- Safe to re-run: every statement is idempotent. Works on a fresh project and on a v2 database.
-- Run in Supabase SQL Editor. Create the first Auth user, then promote it to admin
-- manually with the UPDATE statement at the bottom. Never expose service_role keys.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Customer',
  role text not null default 'customer' check (role in ('customer','admin')),
  created_at timestamptz not null default now()
);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  game_name text not null,
  description text not null default '',
  price_satang bigint not null check (price_satang > 0),
  image_path text,
  status text not null default 'active' check (status in ('active','reserved','sold','hidden')),
  attributes jsonb not null default '{}'::jsonb,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  buyer_id uuid not null references public.profiles(id),
  status text not null default 'reserved'
    check (status in ('reserved','negotiating','processing','completed','cancelled')),
  total_satang bigint not null check (total_satang > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null,
  unit_price_satang bigint not null check (unit_price_satang > 0),
  quantity integer not null default 1 check (quantity = 1)
);



-- v3 additions -------------------------------------------------------------
alter table public.products add column if not exists reserved_until timestamptz;
alter table public.orders add column if not exists expires_at timestamptz;
alter table public.orders add column if not exists buyer_contact text
  check (buyer_contact is null or char_length(buyer_contact) between 3 and 100);
alter table public.orders alter column status set default 'reserved';

-- LINE-only order lifecycle. Existing payment-era states are migrated without charging anyone.
do $$
declare c record;
begin
  for c in select conname from pg_constraint where conrelid='public.orders'::regclass and contype='c'
    and pg_get_constraintdef(oid) like '%status%'
  loop execute format('alter table public.orders drop constraint %I',c.conname); end loop;
end $$;
update public.orders set status = case
  when status in ('pending_approval','awaiting_payment','paid') then 'reserved'
  when status = 'refunded' then 'cancelled'
  else status end;
alter table public.orders add constraint orders_status_check
  check (status in ('reserved','negotiating','processing','completed','cancelled'));

-- One-row shop settings (shop name, main game, public contact channel).
create table if not exists public.store_settings (
  id boolean primary key default true check (id),
  store_name text not null default 'Crystal Ribbon',
  main_game text not null default '',
  contact text not null default '',
  updated_at timestamptz not null default now()
);
alter table public.store_settings add column if not exists site_content jsonb not null default '{}'::jsonb;
insert into public.store_settings (id) values (true) on conflict (id) do nothing;

create or replace function public.is_admin()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin'
  );
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name, role)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email,'@',1)), 'customer')
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.store_settings enable row level security;

drop policy if exists "profiles: own or admin read" on public.profiles;
create policy "profiles: own or admin read" on public.profiles
for select to authenticated using (id = (select auth.uid()) or public.is_admin());
drop policy if exists "profiles: admin update" on public.profiles;
create policy "profiles: admin update" on public.profiles
for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- Public visitors can see listed products (active / reserved / sold) so the shop can show "ขายแล้ว".
-- Hidden products are visible to the admin only. To show only active items, change the list to ('active').
drop policy if exists "products: public active read" on public.products;
drop policy if exists "products: public listed read" on public.products;
create policy "products: public listed read" on public.products
for select to anon, authenticated using (status in ('active','reserved','sold') or public.is_admin());
drop policy if exists "products: admin insert" on public.products;
create policy "products: admin insert" on public.products
for insert to authenticated with check (public.is_admin());
drop policy if exists "products: admin update" on public.products;
create policy "products: admin update" on public.products
for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "products: admin delete" on public.products;
create policy "products: admin delete" on public.products
for delete to authenticated using (public.is_admin());

-- Orders and items are created/updated by the trusted server only.
-- Buyers can only read their own records; the admin can review all records.
drop policy if exists "orders: buyer or admin read" on public.orders;
create policy "orders: buyer or admin read" on public.orders
for select to authenticated using (buyer_id = (select auth.uid()) or public.is_admin());
drop policy if exists "order items: buyer or admin read" on public.order_items;
create policy "order items: buyer or admin read" on public.order_items
for select to authenticated using (
  exists (select 1 from public.orders o where o.id = order_id
    and (o.buyer_id = (select auth.uid()) or public.is_admin()))
);


-- Order state changes are performed only by the authenticated Admin API (service role).
revoke insert, update, delete on public.orders from anon, authenticated;

-- Shop settings: public read (the contact channel is shown to customers), admin-only write.
drop policy if exists "store settings: public read" on public.store_settings;
create policy "store settings: public read" on public.store_settings
for select to anon, authenticated using (true);
drop policy if exists "store settings: admin update" on public.store_settings;
create policy "store settings: admin update" on public.store_settings
for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- Create a PUBLIC storage bucket named product-images in Supabase Storage.
-- Public read for product images; uploads/updates/deletes restricted to admin.
-- Server-side limits: 8 MB and JPG/PNG/WebP only (no SVG).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 8388608, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 8388608,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists "product images: public read" on storage.objects;
create policy "product images: public read" on storage.objects
for select to anon, authenticated using (bucket_id = 'product-images');
drop policy if exists "product images: admin upload" on storage.objects;
create policy "product images: admin upload" on storage.objects
for insert to authenticated with check (bucket_id = 'product-images' and public.is_admin());
drop policy if exists "product images: admin update" on storage.objects;
create policy "product images: admin update" on storage.objects
for update to authenticated using (bucket_id = 'product-images' and public.is_admin())
with check (bucket_id = 'product-images' and public.is_admin());
drop policy if exists "product images: admin delete" on storage.objects;
create policy "product images: admin delete" on storage.objects
for delete to authenticated using (bucket_id = 'product-images' and public.is_admin());

-- After signing up your real owner account in Supabase Auth, promote it once:
-- update public.profiles set role = 'admin' where id = (select id from auth.users where email = 'YOUR-OWNER-EMAIL');

-- ===== v3.3: ราคาลด + ชื่อเล่นไม่ซ้ำ (รันซ้ำได้) =====
alter table public.products add column if not exists sale_price_satang bigint;
alter table public.products drop constraint if exists products_sale_price_valid;
alter table public.products add constraint products_sale_price_valid
  check (sale_price_satang is null or (sale_price_satang > 0 and sale_price_satang < price_satang));
create unique index if not exists profiles_display_name_ci_key on public.profiles (lower(display_name));
notify pgrst, 'reload schema';

-- ===== รีวิวจากลูกค้าที่ได้รับสินค้าแล้ว (รันซ้ำได้) =====
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id) on delete cascade,
  buyer_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 5 and 500),
  approved boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.reviews enable row level security;
revoke all on public.reviews from anon, authenticated;
grant select on public.reviews to authenticated;
grant update (approved) on public.reviews to authenticated;
drop policy if exists "reviews: own or admin read" on public.reviews;
create policy "reviews: own or admin read" on public.reviews
for select to authenticated using (buyer_id = (select auth.uid()) or public.is_admin());
drop policy if exists "reviews: admin update" on public.reviews;
create policy "reviews: admin update" on public.reviews
for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- เขียนรีวิวได้เฉพาะเจ้าของคำสั่งซื้อที่ส่งมอบแล้ว 1 คำสั่งซื้อต่อ 1 รีวิว
create or replace function public.submit_review(p_order_id uuid, p_body text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.orders
    where id = p_order_id and buyer_id = auth.uid() and status = 'completed') then
    raise exception 'order not eligible';
  end if;
  insert into public.reviews (order_id, buyer_id, body) values (p_order_id, auth.uid(), trim(p_body));
end;
$$;

-- หน้าร้านอ่านได้เฉพาะรีวิวที่อนุมัติแล้ว และได้เฉพาะชื่อที่ปิดบางส่วน
create or replace function public.public_reviews()
returns table (masked_name text, body text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select left(p.display_name, least(2, greatest(char_length(p.display_name) - 1, 1))) || '***', r.body, r.created_at
  from public.reviews r join public.profiles p on p.id = r.buyer_id
  where r.approved order by r.created_at desc limit 50;
$$;
revoke all on function public.submit_review(uuid, text) from public, anon;
grant execute on function public.submit_review(uuid, text) to authenticated;
grant execute on function public.public_reviews() to anon, authenticated;
notify pgrst, 'reload schema';

-- ===== คะแนนรีวิว 1-5 ดาว (รันซ้ำได้; รีวิวเดิมไม่มีคะแนน และไม่ถูกนำมาคิดค่าเฉลี่ย) =====
alter table public.reviews add column if not exists rating smallint check (rating between 1 and 5);

create or replace function public.submit_review(p_order_id uuid, p_body text, p_rating int)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_rating is null or p_rating not between 1 and 5 then
    raise exception 'invalid rating';
  end if;
  perform public.submit_review(p_order_id, p_body);
  update public.reviews set rating = p_rating where order_id = p_order_id and buyer_id = auth.uid();
end;
$$;

create or replace function public.public_reviews_rated()
returns table (masked_name text, body text, created_at timestamptz, rating smallint, total bigint, average numeric)
language sql stable security definer set search_path = public as $$
  select left(p.display_name, least(2, greatest(char_length(p.display_name) - 1, 1))) || '***',
    r.body, r.created_at, r.rating, count(*) over (), avg(r.rating) over ()
  from public.reviews r join public.profiles p on p.id = r.buyer_id
  where r.approved order by r.created_at desc limit 200;
$$;
revoke all on function public.submit_review(uuid, text, int) from public, anon;
grant execute on function public.submit_review(uuid, text, int) to authenticated;
grant execute on function public.public_reviews_rated() to anon, authenticated;
notify pgrst, 'reload schema';
