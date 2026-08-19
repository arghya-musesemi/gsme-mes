-- 002_lot_identity.sql
-- Non-destructive constraints only. Fails while duplicate lot numbers exist
-- in source data — resolve them either through the application (unique
-- lot_number rejects new duplicates) or via the optional
-- db/admin/002_reconcile_legacy_lots.sql script before running this.

do $$
declare v_blank int; v_dup int;
begin
  select count(*) into v_blank from lot_table where lot_number is null or btrim(lot_number) = '';
  if v_blank > 0 then
    raise exception '002 preflight failed: % lots have null/blank lot_number', v_blank;
  end if;

  select count(*) into v_dup from (
    select lot_number from lot_table group by lot_number having count(*) > 1
  ) d;
  if v_dup > 0 then
    raise exception '002 preflight failed: % duplicate lot_number values remain. Resolve via db/admin/002_reconcile_legacy_lots.sql or application data entry.', v_dup;
  end if;
end $$;

alter table lot_table alter column lot_number set not null;
alter table lot_table add constraint lot_number_nonempty check (btrim(lot_number) <> '');
alter table lot_table add constraint lot_table_lot_number_unique unique (lot_number);
