-- =====================================================================
-- Gulshan ElectroGas & Sanitary Store - secure Supabase setup
-- Owner UID: c5220b4c-0670-4744-9c39-6e469fd88005
-- Run this once in Supabase -> SQL Editor -> New query -> Run
-- Customers can only READ. Only the owner account can add/edit/delete.
-- =====================================================================

-- 1. Helper: is the current logged-in user the owner?
create or replace function public.is_owner()
returns boolean
language sql
stable
as $$
  select auth.uid() = 'c5220b4c-0670-4744-9c39-6e469fd88005'::uuid;
$$;

-- 2. Tables
create table if not exists public.categories (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  slug        text unique,
  sort_order  int  not null default 0,
  created_at  timestamptz not null default now()
);

create table if not exists public.products (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  brand        text,
  category_id  uuid references public.categories(id) on delete set null,
  price        text,                       -- text so you can write "Contact for price"
  description  text,
  images       text[] not null default '{}', -- public image URLs
  featured     boolean not null default false,
  published    boolean not null default true,
  created_at   timestamptz not null default now()
);

create table if not exists public.slides (
  id          uuid primary key default gen_random_uuid(),
  image_url   text not null,
  title       text,
  subtitle    text,
  link        text,
  sort_order  int  not null default 0,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

create table if not exists public.settings (
  key    text primary key,
  value  text
);

create index if not exists products_category_idx on public.products(category_id);
create index if not exists products_created_idx  on public.products(created_at desc);

-- 3. Default settings (edit later from the admin panel)
insert into public.settings (key, value) values
  ('store_name',    'Gulshan ElectroGas & Sanitary Store'),
  ('address',       'Outfall Road, Lahore, Pakistan'),
  ('whatsapp',      '923234220078'),
  ('phone',         '0339-4220078'),
  ('logo_url',      ''),
  ('facebook',      ''),
  ('instagram',     ''),
  ('tiktok',        ''),
  ('google_maps',   '')
on conflict (key) do nothing;

-- 4. Row Level Security: everyone reads, only owner writes
alter table public.categories enable row level security;
alter table public.products   enable row level security;
alter table public.slides     enable row level security;
alter table public.settings   enable row level security;

-- clean re-run
drop policy if exists "public read categories" on public.categories;
drop policy if exists "owner write categories" on public.categories;
drop policy if exists "public read products"   on public.products;
drop policy if exists "owner write products"   on public.products;
drop policy if exists "public read slides"     on public.slides;
drop policy if exists "owner write slides"     on public.slides;
drop policy if exists "public read settings"   on public.settings;
drop policy if exists "owner write settings"   on public.settings;

create policy "public read categories" on public.categories for select using (true);
create policy "owner write categories" on public.categories for all
  using (public.is_owner()) with check (public.is_owner());

-- customers see only published products; owner sees everything
create policy "public read products" on public.products for select
  using (published = true or public.is_owner());
create policy "owner write products" on public.products for all
  using (public.is_owner()) with check (public.is_owner());

create policy "public read slides" on public.slides for select
  using (active = true or public.is_owner());
create policy "owner write slides" on public.slides for all
  using (public.is_owner()) with check (public.is_owner());

create policy "public read settings" on public.settings for select using (true);
create policy "owner write settings" on public.settings for all
  using (public.is_owner()) with check (public.is_owner());

-- 5. Image storage bucket (public read, owner-only upload/replace/delete)
insert into storage.buckets (id, name, public)
values ('gulshan-images', 'gulshan-images', true)
on conflict (id) do update set public = true;

drop policy if exists "public read images"   on storage.objects;
drop policy if exists "owner insert images"  on storage.objects;
drop policy if exists "owner update images"  on storage.objects;
drop policy if exists "owner delete images"  on storage.objects;

create policy "public read images" on storage.objects for select
  using (bucket_id = 'gulshan-images');
create policy "owner insert images" on storage.objects for insert
  with check (bucket_id = 'gulshan-images' and public.is_owner());
create policy "owner update images" on storage.objects for update
  using (bucket_id = 'gulshan-images' and public.is_owner());
create policy "owner delete images" on storage.objects for delete
  using (bucket_id = 'gulshan-images' and public.is_owner());
