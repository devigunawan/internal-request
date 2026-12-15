-- Fungsi hanya untuk user login; tamu (anon) tidak boleh memanggil.
revoke execute on all functions in schema public from public, anon;
grant execute on function public.has_role(text), public.is_staff(), public.can_view_ir(bigint), public.can_view_po(bigint),
  public.submit_ir(bigint), public.decide_ir(bigint,text,text), public.cancel_ir(bigint,text),
  public.set_item_type(bigint,text,text), public.create_po(bigint,date,text,jsonb), public.issue_po(bigint),
  public.cancel_po(bigint,text), public.create_bapb(bigint,date,text,jsonb),
  public.record_asset_ws(bigint,text,text,text,text), public.record_asset_erp(bigint,text),
  public.create_manual_asset(text,text,text,text,text,text,numeric,date,text),
  public.record_payment(bigint,text,numeric,date,text,date,bigint,text,text)
  to authenticated;
alter default privileges in schema public revoke execute on functions from public, anon;
