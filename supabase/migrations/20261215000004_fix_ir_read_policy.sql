-- Baris IR baru harus langsung terbaca pengajunya (dibutuhkan saat insert ... returning).
drop policy ir_read on public.ir_headers;
create policy ir_read on public.ir_headers for select to authenticated
  using (requester_id = auth.uid() or can_view_ir(id));
