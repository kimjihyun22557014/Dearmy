begin;

create table if not exists dear_my_private.operator_browser (
  singleton boolean primary key default true check (singleton),
  token_hash bytea not null check (octet_length(token_hash) = 32)
);
alter table dear_my_private.operator_browser enable row level security;
revoke all on table dear_my_private.operator_browser from public, anon, authenticated;

create or replace function public.dear_my_verify_operator(browser_token text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from dear_my_private.operator_browser as browser
    where length(browser_token) = 64
      and browser.token_hash = pg_catalog.sha256(pg_catalog.convert_to(browser_token, 'UTF8'))
  );
$$;

create or replace function public.dear_my_edit_as_operator(
  browser_token text, entry_id uuid, entry_name text, entry_duration text, entry_story text
) returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.dear_my_verify_operator(browser_token) then
    return false;
  end if;
  update public.dear_my_entries as entry
  set name = entry_name, duration = entry_duration, story = entry_story
  where entry.id = dear_my_edit_as_operator.entry_id;
  return found;
end;
$$;

revoke all on function public.dear_my_verify_operator(text) from public, anon, authenticated;
revoke all on function public.dear_my_edit_as_operator(text, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.dear_my_verify_operator(text) to anon, authenticated;
grant execute on function public.dear_my_edit_as_operator(text, uuid, text, text, text) to anon, authenticated;
notify pgrst, 'reload schema';

commit;
