-- RATHOD HUB • AI Doctor Image Generation
-- Safe to run more than once. Daily limit is 3 generated images per user,
-- based on Asia/Kolkata calendar date. Quota rows are server-managed only.

create table if not exists public.ai_image_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  usage_date date not null,
  slot_number smallint not null check (slot_number between 1 and 3),
  prompt text not null,
  image_path text,
  provider_cost numeric(12,6),
  created_at timestamptz not null default now(),
  constraint ai_image_usage_user_date_slot_unique
    unique(user_id, usage_date, slot_number)
);

alter table public.ai_image_usage enable row level security;
revoke all on public.ai_image_usage from anon, authenticated, public;
grant all on public.ai_image_usage to service_role;

alter table public.ai_doctor_messages
  add column if not exists image_path text;

create or replace function public.reserve_ai_image_slot(
  p_user_id uuid,
  p_usage_date date,
  p_prompt text
) returns smallint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_slot smallint;
  v_candidate smallint;
begin
  if p_user_id is null or p_usage_date is null or length(coalesce(p_prompt,'')) = 0 then
    raise exception 'Invalid image quota reservation';
  end if;

  for v_candidate in 1..3 loop
    v_slot := null;
    insert into public.ai_image_usage(user_id, usage_date, slot_number, prompt)
      values (p_user_id, p_usage_date, v_candidate, left(p_prompt, 4000))
      on conflict (user_id, usage_date, slot_number) do nothing
      returning slot_number into v_slot;
    if v_slot is not null then
      return v_slot;
    end if;
  end loop;

  return null;
end;
$$;

revoke all on function public.reserve_ai_image_slot(uuid,date,text)
  from public, anon, authenticated;
grant execute on function public.reserve_ai_image_slot(uuid,date,text)
  to service_role;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values (
  'ai-generated-images',
  'ai-generated-images',
  false,
  12582912,
  array['image/png','image/jpeg','image/webp']
)
on conflict (id) do nothing;

drop policy if exists "AI image owner can read own generated images" on storage.objects;
create policy "AI image owner can read own generated images"
on storage.objects for select to authenticated
using (
  bucket_id = 'ai-generated-images'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists "AI image owner can delete own generated images" on storage.objects;
create policy "AI image owner can delete own generated images"
on storage.objects for delete to authenticated
using (
  bucket_id = 'ai-generated-images'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);
