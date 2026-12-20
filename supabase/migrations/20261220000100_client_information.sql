-- Item 1, Client information: two more claim preparer details, and one operation that saves the client and its
-- tax year together. Adds columns and replaces public.save_client. No existing row is changed.

-- claim_preparer stays, and holds the preparer's name.
alter table public.clients
  add column claim_preparer_business_number text not null default '',
  add column billing_arrangement text not null default '';

create or replace function public.save_client(p_id uuid, p_data jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c public.clients;
  old_phone text;
  is_new boolean := p_id is null;
begin
  perform private.require_allowed(private.has_perm('client.manage'));
  if not is_new then
    perform private.require_visible(private.can_view_client(p_id), 'client');
    select * into c from public.clients where id = p_id for update;
    perform private.require_visible(found, 'client');
  end if;
  old_phone := coalesce(c.contact_phone, '');
  c.name := private.pick(p_data, 'name', coalesce(c.name, ''));
  c.business_number := private.pick(p_data, 'businessNumber', coalesce(c.business_number, ''));
  c.industry := private.pick(p_data, 'industry', coalesce(c.industry, ''));
  c.address := private.pick(p_data, 'address', coalesce(c.address, ''));
  c.contact_name := private.pick(p_data, 'contactName', coalesce(c.contact_name, ''));
  c.contact_email := private.pick(p_data, 'contactEmail', coalesce(c.contact_email, ''));
  c.contact_phone := private.pick(p_data, 'contactPhone', old_phone);
  c.claim_preparer := private.pick(p_data, 'claimPreparer', coalesce(c.claim_preparer, ''));
  c.claim_preparer_business_number := private.pick(p_data, 'claimPreparerBusinessNumber', coalesce(c.claim_preparer_business_number, ''));
  c.billing_arrangement := private.pick(p_data, 'billingArrangement', coalesce(c.billing_arrangement, ''));
  c.status := private.pick(p_data, 'status', coalesce(c.status, 'potential'));
  perform private.check_client(c);
  -- Only a changed number is checked, so a client saved before this rule can still be edited.
  if c.contact_phone not in ('', old_phone) and (c.contact_phone !~* '^[0-9+(). x/-]+$' or length(regexp_replace(c.contact_phone, '[^0-9]', '', 'g')) < 7) then
    perform private.invalid('contactPhone', 'Enter a valid phone number, like 416-555-0100.');
  end if;
  if is_new then
    insert into public.clients (name, business_number, industry, address, contact_name, contact_email, contact_phone, claim_preparer, claim_preparer_business_number, billing_arrangement, status)
      values (c.name, c.business_number, c.industry, c.address, c.contact_name, c.contact_email, c.contact_phone, c.claim_preparer, c.claim_preparer_business_number, c.billing_arrangement, c.status) returning * into c;
  else
    update public.clients set (name, business_number, industry, address, contact_name, contact_email, contact_phone, claim_preparer, claim_preparer_business_number, billing_arrangement, status)
      = (c.name, c.business_number, c.industry, c.address, c.contact_name, c.contact_email, c.contact_phone, c.claim_preparer, c.claim_preparer_business_number, c.billing_arrangement, c.status) where id = p_id returning * into c;
  end if;
  perform private.log(case when is_new then 'client.created' else 'client.updated' end, 'client', c.id,
    case when is_new then 'added the client ' else 'updated ' end || c.name, c.id);
  return to_jsonb(c);
end $$;

/*
 * Saves a client and one of its tax years in one transaction, so a refused year never leaves half of it behind.
 * Without p_client_id the client is created; without p_year_id a year is added when its details are given.
 * save_client and save_fiscal_year check permission and validate.
 */
create function public.save_client_information(p_client_id uuid, p_year_id uuid, p_data jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  year_keys constant text[] := array['label', 'startDate', 'endDate'];
  has_year constant boolean := p_data ?| year_keys;
  client_data constant jsonb := p_data - year_keys;
  target_client uuid := p_client_id;
  saved jsonb;
begin
  perform private.require_allowed(private.has_perm('client.manage'));
  if p_year_id is not null then
    perform private.require_visible(exists (select 1 from public.fiscal_years y where y.id = p_year_id and y.client_id = p_client_id), 'fiscal year');
  end if;
  if p_client_id is null or client_data <> '{}' or not has_year then
    saved := public.save_client(p_client_id, client_data);
    target_client := (saved ->> 'id')::uuid;
  end if;
  if has_year then
    perform public.save_fiscal_year(p_year_id, (p_data - array(select jsonb_object_keys(client_data))) || jsonb_build_object('clientId', target_client));
  end if;
  return coalesce(saved, (select to_jsonb(c) from public.clients c where c.id = p_client_id));
end $$;
revoke all on function public.save_client_information(uuid, uuid, jsonb) from public, anon;
grant execute on function public.save_client_information(uuid, uuid, jsonb) to authenticated;
