-- Retain the draft, versions, steps, and audit history after subscriber removal.
begin;
alter table public.campaign_editor_drafts
  drop constraint campaign_editor_drafts_state_check,
  add constraint campaign_editor_drafts_state_check
    check (state in ('draft', 'activating', 'activated', 'blocked', 'removed'));

create function public.remove_newsletter_draft(p_owner text, p_id uuid, p_revision integer)
returns void language plpgsql security invoker set search_path=public,pg_temp as $$
declare draft public.campaign_editor_drafts;
declare campaign public.campaigns;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_id::text, 731));
  select * into campaign from public.campaigns where id = p_id and owner_id = p_owner for update;
  if not found then raise exception 'not_found'; end if;
  select * into draft from public.campaign_editor_drafts
    where campaign_id = p_id and owner_id = p_owner for update;
  if not found or coalesce(draft.snapshot->>'id', '') not like 'newsletter-%' then
    raise exception 'not_found';
  end if;
  if draft.revision <> p_revision then raise exception 'revision_conflict'; end if;
  if draft.state = 'removed' then return; end if;
  if draft.state <> 'draft' or campaign.status <> 'draft' or campaign.provider <> 'mock'
      or campaign.live_launched is distinct from false
      or jsonb_array_length(draft.snapshot->'steps') is distinct from 1
      or draft.snapshot->'steps'->0->>'type' is distinct from 'email'
      or exists (select 1 from public.campaign_recipients where campaign_id = p_id)
      or exists (select 1 from public.campaign_step_runs where campaign_id = p_id)
      or exists (select 1 from public.outbound_messages where campaign_id = p_id::text) then
    raise exception 'draft_locked';
  end if;
  update public.campaign_editor_drafts
    set state = 'removed', updated_at = now()
    where campaign_id = p_id and owner_id = p_owner;
  insert into public.audit_logs(owner_id, action, entity_type, entity_id, metadata)
    values (p_owner, 'NEWSLETTER_DRAFT_REMOVED', 'campaign', p_id, jsonb_build_object('revision', p_revision));
end $$;

revoke all on function public.remove_newsletter_draft(text, uuid, integer) from public, anon, authenticated;
grant execute on function public.remove_newsletter_draft(text, uuid, integer) to service_role;
commit;
