-- Run once in Supabase -> SQL Editor: adds a separate mobile banner image to slides.
alter table public.slides add column if not exists mobile_image_url text;
