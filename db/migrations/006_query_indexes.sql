-- 006_query_indexes.sql
-- See §10.6. Plain CREATE INDEX inside the transaction — table sizes here
-- don't justify CONCURRENTLY.

create index if not exists demand_product_dock_idx on demand (product_id, requested_dock_date, id);
create index if not exists lot_table_product_hold_commit_idx on lot_table (product_id, is_hold, commit_date, id);
create index if not exists lot_table_vendor_product_idx on lot_table (vendor_id, product_id);
create index if not exists product_process_name_idx on product (process, product_name, id);
create index if not exists product_flow_parent_idx on product_flow (parent_product_id);
create index if not exists vendor_product_vendor_idx on vendor_product (vendor_id);
create index if not exists plan_run_status_id_idx on plan_run (status, run_id desc);
create index if not exists plan_build_run_week_seq_idx on plan_build (run_id, week_start, seq, product_id);
create index if not exists plan_capacity_allocation_run_week_idx on plan_capacity_allocation (run_id, week_start, product_id, priority);
create index if not exists plan_wip_flush_run_included_idx on plan_wip_flush (run_id, included, fg_available_date);
create index if not exists plan_message_run_severity_idx on plan_message (run_id, severity);
