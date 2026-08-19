-- db/admin/002_reconcile_legacy_lots.sql
-- OPTIONAL operator artifact. Never invoked by scripts/migrate.mjs.
--
-- The planner's p_dedup_lots=true control already produces the correct
-- planning result (521,705 FG-equivalent WIP flush) WITHOUT deleting source
-- rows — see the amended blueprint. This script exists only for an operator
-- who wants the three stale FT rows physically removed from source data, so
-- that migration 002's UNIQUE(lot_number) constraint can be applied.
--
-- Requires a fresh snapshot before running against any database that matters.
-- Aborts unless the exact expected UUIDs, quantities, and counts match.

begin;

lock table lot_table in exclusive mode;

do $$
declare
  v_dup_count int;
  v_ft_count int;
begin
  select count(distinct lot_number) into v_dup_count
  from (
    select lot_number from lot_table group by lot_number having count(*) > 1
  ) d;

  if v_dup_count <> 3 then
    raise exception 'expected exactly 3 duplicate lot numbers, found %', v_dup_count;
  end if;

  select count(*) into v_ft_count
  from lot_table
  where lot_number in ('PACF36.01','PACF36.02','PACF36.03')
    and id in (
      '8df5a27d-287d-4a07-898e-ca966295b868',
      '1c987a0f-dcdf-457a-aa6e-6aa8d4b571cd',
      '576c4ae3-6041-4884-9773-83d192bcf8d9'
    );

  if v_ft_count <> 3 then
    raise exception 'expected exactly 3 stale FT rows with the approved UUIDs, found %', v_ft_count;
  end if;
end $$;

-- Retained FG rows: ab038562-550e-4fa4-8dbd-6704942166ff (15,830)
--                   c36ea30c-2bf0-496f-b5c2-af21a2b57bc1 (15,171)
--                   34abfa86-6897-4c8f-bc1e-42c2f06f4669 (16,012)
do $$
declare v_bad int;
begin
  select count(*) into v_bad from lot_table
   where id = 'ab038562-550e-4fa4-8dbd-6704942166ff' and current_quantity <> 15830
      or id = 'c36ea30c-2bf0-496f-b5c2-af21a2b57bc1' and current_quantity <> 15171
      or id = '34abfa86-6897-4c8f-bc1e-42c2f06f4669' and current_quantity <> 16012;
  if v_bad > 0 then
    raise exception 'retained FG quantities do not match the approved reconciliation report';
  end if;
end $$;

delete from lot_table where id in (
  '8df5a27d-287d-4a07-898e-ca966295b868',
  '1c987a0f-dcdf-457a-aa6e-6aa8d4b571cd',
  '576c4ae3-6041-4884-9773-83d192bcf8d9'
);

do $$
declare v_dup int; v_blank int;
begin
  select count(*) into v_dup from (
    select lot_number from lot_table group by lot_number having count(*) > 1
  ) d;
  if v_dup > 0 then
    raise exception 'post-reconciliation: % duplicate lot numbers remain', v_dup;
  end if;

  select count(*) into v_blank from lot_table where lot_number is null or btrim(lot_number) = '';
  if v_blank > 0 then
    raise exception 'post-reconciliation: % lots have null/blank lot_number', v_blank;
  end if;
end $$;

commit;
