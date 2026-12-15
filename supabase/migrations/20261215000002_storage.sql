-- Bucket privat untuk lampiran IR dan bukti bayar
insert into storage.buckets (id, name, public) values ('lampiran', 'lampiran', false)
on conflict (id) do nothing;

create policy "lampiran_read" on storage.objects for select to authenticated
  using (bucket_id = 'lampiran');
create policy "lampiran_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'lampiran' and owner = auth.uid());
create policy "lampiran_delete_own" on storage.objects for delete to authenticated
  using (bucket_id = 'lampiran' and owner = auth.uid());
