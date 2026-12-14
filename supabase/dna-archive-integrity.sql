-- Integrity guard for private DNA archive rows. NOT applied automatically: review, then run once in the project's SQL editor.
-- 1) A stored report is write-once: once it is set, nobody (including the custodian) can overwrite it.
-- 2) Status changes follow an explicit state machine, so a custodian cannot mark an upload as reviewed.
create function lx_dna_internal.guard_archive_update() returns trigger language plpgsql set search_path='' as $$
begin
 if new.report is distinct from old.report and old.report<>'{}'::jsonb then
  raise exception 'Stored report is immutable';
 end if;
 if new.status is distinct from old.status then
  if not (
   (old.status='uploading' and new.status in ('saved','awaiting_review','upload_failed')) or
   (old.status='upload_failed' and new.status='uploading')
  ) then
   raise exception 'Invalid status transition % -> %', old.status, new.status;
  end if;
 end if;
 return new;
end $$;
revoke all on function lx_dna_internal.guard_archive_update() from public,anon,authenticated;
create trigger dna_archive_guard before update on public.lx_dna_archive for each row execute function lx_dna_internal.guard_archive_update();

-- 3) Profiles: clients may read only their own row; no client-side writes of any kind.
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
