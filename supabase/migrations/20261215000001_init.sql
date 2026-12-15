-- =====================================================================
-- Aplikasi Internal Request (IR)
-- Alur: IR -> approval berjenjang -> PO -> BAPB -> nomor aset (WS)
--       -> input ERP (Aset On Balance Sheet) -> pembayaran Finance
-- Semua perubahan status lewat fungsi (RPC) di bawah; tabel transaksi
-- tidak bisa diubah langsung dari aplikasi kecuali draft IR.
-- =====================================================================

-- ---------- Master data ----------------------------------------------
create table public.departments (
  id bigint generated always as identity primary key,
  code text not null unique,
  name text not null,
  is_ws boolean not null default false,          -- departemen Work Space (dahulu GA)
  active boolean not null default true
);

create table public.positions (
  id bigint generated always as identity primary key,
  name text not null unique,                     -- mis. Staf, Supervisor, Kepala Departemen, Direktur
  level int not null default 0
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text,
  department_id bigint references public.departments(id),
  position_id bigint references public.positions(id),
  manager_id uuid references public.profiles(id),
  roles text[] not null default '{}'
    check (roles <@ array['procurement','ws','accounting','finance','admin']::text[]),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index on public.profiles(department_id);
create index on public.profiles(position_id);
create index on public.profiles(manager_id);

create table public.vendors (
  id bigint generated always as identity primary key,
  name text not null,
  npwp text,
  address text,
  phone text,
  email text,
  bank_account text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.item_categories (
  id bigint generated always as identity primary key,
  name text not null unique,
  default_type text not null default 'konsumtif'
    check (default_type in ('konsumtif','aset_on_bs','aset_off_bs'))
);

-- Matriks approval: kombinasi departemen x nilai IR x kategori (kolom kosong = semua)
create table public.approval_rules (
  id bigint generated always as identity primary key,
  name text not null,
  department_id bigint references public.departments(id),
  category_id bigint references public.item_categories(id),
  min_amount numeric(18,2) not null default 0,
  max_amount numeric(18,2),
  priority int not null default 100,
  active boolean not null default true,
  check (max_amount is null or max_amount >= min_amount)
);

create table public.approval_rule_steps (
  id bigint generated always as identity primary key,
  rule_id bigint not null references public.approval_rules(id) on delete cascade,
  step_no int not null,
  approver_type text not null check (approver_type in ('manager','position','user')),
  position_id bigint references public.positions(id),
  user_id uuid references public.profiles(id),
  unique (rule_id, step_no),
  check ((approver_type = 'position') = (position_id is not null)),
  check ((approver_type = 'user') = (user_id is not null))
);

-- ---------- Transaksi --------------------------------------------------
create table public.doc_counters (
  prefix text not null,
  period text not null,
  last_no int not null default 0,
  primary key (prefix, period)
);

create table public.ir_headers (
  id bigint generated always as identity primary key,
  ir_no text unique,                                   -- diisi saat submit pertama
  requester_id uuid not null default auth.uid() references public.profiles(id),
  department_id bigint references public.departments(id),
  purpose text not null default '',
  needed_date date,
  notes text,
  total_estimate numeric(18,2) not null default 0,
  status text not null default 'draft' check (status in (
    'draft','waiting_approval','revision','rejected','approved','in_procurement',
    'ordered','partially_received','waiting_asset','waiting_payment','completed','cancelled')),
  current_step int,
  approval_round int not null default 0,
  submitted_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.ir_headers(requester_id);
create index on public.ir_headers(status);

create table public.ir_items (
  id bigint generated always as identity primary key,
  ir_id bigint not null references public.ir_headers(id) on delete cascade,
  line_no int not null default 1,
  item_name text not null,
  specification text,
  qty numeric(14,2) not null check (qty > 0),
  uom text not null default 'pcs',
  est_price numeric(18,2) not null default 0 check (est_price >= 0),
  category_id bigint references public.item_categories(id),
  item_type text not null default 'konsumtif'
    check (item_type in ('konsumtif','aset_on_bs','aset_off_bs'))
);
create index on public.ir_items(ir_id);

create table public.ir_approvals (
  id bigint generated always as identity primary key,
  ir_id bigint not null references public.ir_headers(id) on delete cascade,
  round int not null,
  step_no int not null,
  approver_id uuid not null references public.profiles(id),
  decision text not null default 'pending'
    check (decision in ('pending','approved','rejected','returned','skipped','cancelled')),
  note text,
  decided_at timestamptz,
  unique (ir_id, round, step_no)
);
create index on public.ir_approvals(approver_id, decision);

create table public.purchase_orders (
  id bigint generated always as identity primary key,
  po_no text unique not null,
  vendor_id bigint not null references public.vendors(id),
  po_date date not null default current_date,
  status text not null default 'draft' check (status in ('draft','issued','cancelled')),
  notes text,
  created_by uuid not null default auth.uid() references public.profiles(id),
  issued_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.purchase_orders(vendor_id);

create table public.po_items (
  id bigint generated always as identity primary key,
  po_id bigint not null references public.purchase_orders(id) on delete cascade,
  ir_item_id bigint not null references public.ir_items(id),
  qty numeric(14,2) not null check (qty > 0),
  unit_price numeric(18,2) not null check (unit_price >= 0)
);
create index on public.po_items(po_id);
create index on public.po_items(ir_item_id);

create table public.bapb (
  id bigint generated always as identity primary key,
  bapb_no text unique not null,
  po_id bigint not null references public.purchase_orders(id),
  received_by uuid not null default auth.uid() references public.profiles(id),
  received_date date not null default current_date,
  notes text,
  created_at timestamptz not null default now()
);
create index on public.bapb(po_id);

create table public.bapb_items (
  id bigint generated always as identity primary key,
  bapb_id bigint not null references public.bapb(id) on delete cascade,
  po_item_id bigint not null references public.po_items(id),
  qty_received numeric(14,2) not null check (qty_received > 0),
  condition text not null default 'baik'
);
create index on public.bapb_items(bapb_id);
create index on public.bapb_items(po_item_id);

-- Register aset WS: semua aset (On & Off Balance Sheet). Aset dari pembelian
-- punya bapb_item_id; aset lama bisa diinput manual oleh WS (bapb_item_id null).
create table public.assets (
  id bigint generated always as identity primary key,
  bapb_item_id bigint unique references public.bapb_items(id),
  asset_type text not null check (asset_type in ('aset_on_bs','aset_off_bs')),
  name text not null,
  qty numeric(14,2) not null default 1,
  asset_no text unique,
  location text,
  pic_name text,
  condition text,
  acquisition_value numeric(18,2),
  acquisition_date date,
  ws_recorded_by uuid references public.profiles(id),
  ws_recorded_at timestamptz,
  erp_ref text,                                   -- referensi input QAD (hanya On Balance Sheet)
  erp_recorded_by uuid references public.profiles(id),
  erp_recorded_at timestamptz,
  notes text,
  created_at timestamptz not null default now()
);

create table public.payments (
  id bigint generated always as identity primary key,
  po_id bigint not null references public.purchase_orders(id),
  kind text not null check (kind in ('down_payment','termin','settlement')),
  amount numeric(18,2) not null check (amount > 0),
  pay_date date not null default current_date,
  invoice_no text,
  invoice_date date,
  bapb_id bigint references public.bapb(id),
  proof_path text,
  note text,
  created_by uuid not null default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now()
);
create index on public.payments(po_id);

create table public.status_logs (
  id bigint generated always as identity primary key,
  entity text not null,                 -- ir | po | bapb | asset | payment
  entity_id bigint not null,
  from_status text,
  to_status text,
  note text,
  actor_id uuid default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now()
);
create index on public.status_logs(entity, entity_id);

create table public.attachments (
  id bigint generated always as identity primary key,
  ir_id bigint not null references public.ir_headers(id) on delete cascade,
  file_name text not null,
  storage_path text not null,
  uploaded_by uuid not null default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now()
);
create index on public.attachments(ir_id);

-- ---------- Helper ---------------------------------------------------
create or replace function public.has_role(r text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select r = any(roles) from profiles where id = auth.uid()), false)
$$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select cardinality(roles) > 0 from profiles where id = auth.uid()), false)
$$;

create or replace function public.can_view_ir(p_ir bigint) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_staff()
      or exists (select 1 from ir_headers h where h.id = p_ir and h.requester_id = auth.uid())
      or exists (select 1 from ir_approvals a where a.ir_id = p_ir and a.approver_id = auth.uid())
$$;

create or replace function public.can_view_po(p_po bigint) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_staff() or exists (
    select 1 from po_items pi join ir_items ii on ii.id = pi.ir_item_id
    join ir_headers h on h.id = ii.ir_id
    where pi.po_id = p_po and h.requester_id = auth.uid())
$$;

create or replace function public.next_doc_no(p_prefix text) returns text
language plpgsql security definer set search_path = public as $$
declare v_period text := to_char(now() at time zone 'Asia/Jakarta', 'YYMM'); v_no int;
begin
  insert into doc_counters(prefix, period, last_no) values (p_prefix, v_period, 1)
  on conflict (prefix, period) do update set last_no = doc_counters.last_no + 1
  returning last_no into v_no;
  return p_prefix || '-' || v_period || '-' || lpad(v_no::text, 4, '0');
end $$;

create or replace function public.log_status(p_entity text, p_id bigint, p_from text, p_to text, p_note text)
returns void language sql security definer set search_path = public as $$
  insert into status_logs(entity, entity_id, from_status, to_status, note) values (p_entity, p_id, p_from, p_to, p_note)
$$;

-- Profil dibuat otomatis saat user mendaftar; user pertama menjadi admin.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles(id, full_name, email, roles)
  values (new.id,
          coalesce(nullif(new.raw_user_meta_data->>'full_name',''), split_part(new.email,'@',1)),
          new.email,
          case when exists (select 1 from profiles) then '{}'::text[] else array['admin'] end);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Ringkasan per baris & PO --------------------------------
create or replace view public.v_ir_item_progress with (security_invoker = true) as
select ii.*,
  coalesce((select sum(pi.qty) from po_items pi join purchase_orders po on po.id = pi.po_id
            where pi.ir_item_id = ii.id and po.status <> 'cancelled'), 0) as qty_on_po,
  coalesce((select sum(pi.qty) from po_items pi join purchase_orders po on po.id = pi.po_id
            where pi.ir_item_id = ii.id and po.status = 'issued'), 0) as qty_ordered,
  coalesce((select sum(bi.qty_received) from bapb_items bi join po_items pi on pi.id = bi.po_item_id
            where pi.ir_item_id = ii.id), 0) as qty_received
from ir_items ii;

create or replace view public.v_po_summary with (security_invoker = true) as
select po.*, v.name as vendor_name,
  coalesce((select sum(qty * unit_price) from po_items where po_id = po.id), 0) as total,
  coalesce((select sum(bi.qty_received * pi.unit_price) from bapb_items bi
            join po_items pi on pi.id = bi.po_item_id where pi.po_id = po.id), 0) as received_value,
  coalesce((select sum(amount) from payments where po_id = po.id), 0) as paid
from purchase_orders po join vendors v on v.id = po.vendor_id;

create or replace view public.v_ir_list with (security_invoker = true) as
select h.*, p.full_name as requester_name, d.name as department_name,
  (select pa.full_name from ir_approvals a join profiles pa on pa.id = a.approver_id
    where a.ir_id = h.id and a.round = h.approval_round and a.step_no = h.current_step
      and a.decision = 'pending') as current_approver,
  (select a.approver_id from ir_approvals a
    where a.ir_id = h.id and a.round = h.approval_round and a.step_no = h.current_step
      and a.decision = 'pending') as current_approver_id
from ir_headers h join profiles p on p.id = h.requester_id
left join departments d on d.id = h.department_id;

-- ---------- Status IR setelah approval (diturunkan dari data) -------
create or replace function public.recompute_ir_status(p_ir bigint) returns text
language plpgsql security definer set search_path = public as $$
declare v_old text; v_new text;
  v_lines int; v_on_po int; v_ordered int; v_recv_any int; v_recv_all int; v_asset_open int; v_unpaid int;
begin
  select status into v_old from ir_headers where id = p_ir for update;
  if v_old not in ('approved','in_procurement','ordered','partially_received','waiting_asset','waiting_payment','completed') then
    return v_old;
  end if;
  select count(*),
         count(*) filter (where qty_on_po > 0),
         count(*) filter (where qty_ordered >= qty),
         count(*) filter (where qty_received > 0),
         count(*) filter (where qty_received >= qty)
    into v_lines, v_on_po, v_ordered, v_recv_any, v_recv_all
    from v_ir_item_progress where ir_id = p_ir;
  select count(*) into v_asset_open from assets a
    join bapb_items bi on bi.id = a.bapb_item_id join po_items pi on pi.id = bi.po_item_id
    join ir_items ii on ii.id = pi.ir_item_id
   where ii.ir_id = p_ir and (a.asset_no is null or (a.asset_type = 'aset_on_bs' and a.erp_ref is null));
  select count(*) into v_unpaid from v_po_summary s
   where s.status = 'issued' and s.paid < s.total
     and exists (select 1 from po_items pi join ir_items ii on ii.id = pi.ir_item_id
                 where pi.po_id = s.id and ii.ir_id = p_ir);

  v_new := case
    when v_on_po = 0 then 'approved'
    when v_ordered < v_lines then 'in_procurement'
    when v_recv_any = 0 then 'ordered'
    when v_recv_all < v_lines then 'partially_received'
    when v_asset_open > 0 then 'waiting_asset'
    when v_unpaid > 0 then 'waiting_payment'
    else 'completed' end;
  if v_new <> v_old then
    update ir_headers set status = v_new where id = p_ir;
    perform log_status('ir', p_ir, v_old, v_new, null);
  end if;
  return v_new;
end $$;

create or replace function public.recompute_po_irs(p_po bigint) returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select distinct ii.ir_id from po_items pi join ir_items ii on ii.id = pi.ir_item_id where pi.po_id = p_po loop
    perform recompute_ir_status(r.ir_id);
  end loop;
end $$;

-- ---------- IR: submit, approval, batal -----------------------------
create or replace function public.submit_ir(p_ir bigint) returns text
language plpgsql security definer set search_path = public as $$
declare h ir_headers; me profiles; v_dept departments; v_total numeric; v_rule bigint;
  v_round int; v_step int := 0; v_prev uuid; v_approver uuid; s record; v_first int;
begin
  select * into h from ir_headers where id = p_ir for update;
  if not found or h.requester_id <> auth.uid() then raise exception 'IR tidak ditemukan'; end if;
  if h.status not in ('draft','revision') then raise exception 'IR berstatus % tidak bisa disubmit', h.status; end if;
  if not exists (select 1 from ir_items where ir_id = p_ir) then raise exception 'IR belum punya baris barang'; end if;
  if length(trim(h.purpose)) = 0 then raise exception 'Keperluan IR wajib diisi'; end if;
  select * into me from profiles where id = auth.uid();
  select * into v_dept from departments where id = me.department_id;
  if me.department_id is null then raise exception 'Departemen Anda belum diatur oleh admin'; end if;
  if exists (select 1 from ir_items where ir_id = p_ir and item_type <> 'konsumtif') and not coalesce(v_dept.is_ws, false) then
    raise exception 'Barang Aset hanya bisa diajukan oleh user departemen WS';
  end if;
  select coalesce(sum(qty * est_price), 0) into v_total from ir_items where ir_id = p_ir;

  -- aturan paling spesifik menang: departemen + kategori > salah satu > umum, lalu priority
  select r.id into v_rule from approval_rules r
   where r.active
     and (r.department_id is null or r.department_id = me.department_id)
     and (r.category_id is null or r.category_id in (select category_id from ir_items where ir_id = p_ir))
     and v_total >= r.min_amount and (r.max_amount is null or v_total <= r.max_amount)
   order by (r.department_id is not null)::int + (r.category_id is not null)::int desc, r.priority, r.id
   limit 1;

  v_round := h.approval_round + 1;
  if v_rule is null then
    if me.manager_id is null then raise exception 'Atasan Anda belum diatur dan tidak ada aturan approval yang cocok'; end if;
    insert into ir_approvals(ir_id, round, step_no, approver_id) values (p_ir, v_round, 1, me.manager_id);
  else
    for s in select * from approval_rule_steps where rule_id = v_rule order by step_no loop
      v_approver := case s.approver_type
        when 'manager' then me.manager_id
        when 'user' then s.user_id
        else (select p.id from profiles p where p.position_id = s.position_id and p.active
              order by (p.department_id = me.department_id) desc nulls last, p.created_at limit 1) end;
      if v_approver is null then
        raise exception 'Approver untuk layer % belum bisa ditentukan (cek atasan / jabatan di master data)', s.step_no;
      end if;
      v_step := v_step + 1;
      insert into ir_approvals(ir_id, round, step_no, approver_id, decision, decided_at, note)
      values (p_ir, v_round, v_step, v_approver,
              case when v_approver = auth.uid() or v_approver = v_prev then 'skipped' else 'pending' end,
              case when v_approver = auth.uid() or v_approver = v_prev then now() end,
              case when v_approver = auth.uid() or v_approver = v_prev then 'Dilewati otomatis' end);
      v_prev := v_approver;
    end loop;
  end if;

  select min(step_no) into v_first from ir_approvals where ir_id = p_ir and round = v_round and decision = 'pending';
  update ir_headers set
    ir_no = coalesce(ir_no, next_doc_no('IR')),
    department_id = me.department_id,
    total_estimate = v_total,
    approval_round = v_round,
    current_step = v_first,
    submitted_at = now(),
    status = case when v_first is null then 'approved' else 'waiting_approval' end
  where id = p_ir;
  perform log_status('ir', p_ir, h.status, case when v_first is null then 'approved' else 'waiting_approval' end, 'Submit');
  return case when v_first is null then 'approved' else 'waiting_approval' end;
end $$;

create or replace function public.decide_ir(p_ir bigint, p_decision text, p_note text default null) returns text
language plpgsql security definer set search_path = public as $$
declare h ir_headers; a ir_approvals; v_next int; v_status text;
begin
  if p_decision not in ('approved','rejected','returned') then raise exception 'Keputusan tidak dikenal'; end if;
  if p_decision <> 'approved' and coalesce(trim(p_note),'') = '' then raise exception 'Catatan wajib diisi saat menolak atau mengembalikan'; end if;
  select * into h from ir_headers where id = p_ir for update;
  if not found or h.status <> 'waiting_approval' then raise exception 'IR tidak sedang menunggu approval'; end if;
  select * into a from ir_approvals where ir_id = p_ir and round = h.approval_round and step_no = h.current_step;
  if a.approver_id <> auth.uid() or a.decision <> 'pending' then raise exception 'Anda bukan approver layer ini'; end if;
  update ir_approvals set decision = p_decision, note = p_note, decided_at = now() where id = a.id;

  if p_decision = 'approved' then
    select min(step_no) into v_next from ir_approvals
     where ir_id = p_ir and round = h.approval_round and decision = 'pending';
    v_status := case when v_next is null then 'approved' else 'waiting_approval' end;
  else
    update ir_approvals set decision = 'cancelled' where ir_id = p_ir and round = h.approval_round and decision = 'pending';
    v_status := case p_decision when 'rejected' then 'rejected' else 'revision' end;
    v_next := null;
  end if;
  update ir_headers set status = v_status, current_step = v_next where id = p_ir;
  perform log_status('ir', p_ir, h.status, v_status, coalesce(p_note, 'Layer ' || a.step_no || ' ' || p_decision));
  return v_status;
end $$;

create or replace function public.cancel_ir(p_ir bigint, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare h ir_headers;
begin
  select * into h from ir_headers where id = p_ir for update;
  if not found or (h.requester_id <> auth.uid() and not has_role('procurement')) then raise exception 'IR tidak ditemukan'; end if;
  if h.status not in ('draft','revision','waiting_approval','approved') then
    raise exception 'IR yang sudah masuk proses PO tidak bisa dibatalkan';
  end if;
  update ir_approvals set decision = 'cancelled' where ir_id = p_ir and decision = 'pending';
  update ir_headers set status = 'cancelled', current_step = null where id = p_ir;
  perform log_status('ir', p_ir, h.status, 'cancelled', p_note);
end $$;

-- Koreksi jenis barang sebelum BAPB (Procurement / Accounting / WS)
create or replace function public.set_item_type(p_item bigint, p_type text, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare ii ir_items; v_is_ws boolean;
begin
  if not (has_role('procurement') or has_role('accounting') or has_role('ws')) then raise exception 'Tidak berwenang'; end if;
  if coalesce(trim(p_reason),'') = '' then raise exception 'Alasan koreksi wajib diisi'; end if;
  select * into ii from ir_items where id = p_item for update;
  if exists (select 1 from bapb_items bi join po_items pi on pi.id = bi.po_item_id where pi.ir_item_id = p_item) then
    raise exception 'Barang sudah diterima (BAPB), jenis tidak bisa diubah';
  end if;
  select d.is_ws into v_is_ws from ir_headers h join departments d on d.id = h.department_id where h.id = ii.ir_id;
  if p_type <> 'konsumtif' and not coalesce(v_is_ws, false) then raise exception 'Jenis Aset hanya untuk IR dari departemen WS'; end if;
  update ir_items set item_type = p_type where id = p_item;
  perform log_status('ir', ii.ir_id, ii.item_type, p_type, 'Koreksi jenis baris ' || ii.line_no || ': ' || p_reason);
end $$;

-- ---------- Procurement: PO -----------------------------------------
-- p_items: [{"ir_item_id":1,"qty":2,"unit_price":150000}, ...]
create or replace function public.create_po(p_vendor bigint, p_po_date date, p_notes text, p_items jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare v_po bigint; it jsonb; v_item record; v_qty numeric;
begin
  if not has_role('procurement') then raise exception 'Hanya Procurement yang bisa membuat PO'; end if;
  if jsonb_array_length(coalesce(p_items,'[]')) = 0 then raise exception 'PO belum punya baris'; end if;
  insert into purchase_orders(po_no, vendor_id, po_date, notes) values (next_doc_no('PO'), p_vendor, coalesce(p_po_date, current_date), p_notes)
  returning id into v_po;
  for it in select * from jsonb_array_elements(p_items) loop
    select p.*, h.status as ir_status into v_item from v_ir_item_progress p join ir_headers h on h.id = p.ir_id
     where p.id = (it->>'ir_item_id')::bigint;
    if not found then raise exception 'Baris IR tidak ditemukan'; end if;
    if v_item.ir_status not in ('approved','in_procurement','ordered','partially_received') then
      raise exception 'IR untuk barang % belum disetujui', v_item.item_name;
    end if;
    v_qty := (it->>'qty')::numeric;
    if v_qty <= 0 or v_qty > v_item.qty - v_item.qty_on_po then
      raise exception 'Qty PO untuk % melebihi sisa (%)', v_item.item_name, v_item.qty - v_item.qty_on_po;
    end if;
    insert into po_items(po_id, ir_item_id, qty, unit_price) values (v_po, v_item.id, v_qty, (it->>'unit_price')::numeric);
  end loop;
  perform log_status('po', v_po, null, 'draft', null);
  perform recompute_po_irs(v_po);
  return v_po;
end $$;

create or replace function public.issue_po(p_po bigint) returns void
language plpgsql security definer set search_path = public as $$
declare po purchase_orders;
begin
  if not has_role('procurement') then raise exception 'Tidak berwenang'; end if;
  select * into po from purchase_orders where id = p_po for update;
  if po.status <> 'draft' then raise exception 'Hanya PO draft yang bisa diterbitkan'; end if;
  update purchase_orders set status = 'issued', issued_at = now() where id = p_po;
  perform log_status('po', p_po, 'draft', 'issued', null);
  perform recompute_po_irs(p_po);
end $$;

create or replace function public.cancel_po(p_po bigint, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare po purchase_orders;
begin
  if not has_role('procurement') then raise exception 'Tidak berwenang'; end if;
  select * into po from purchase_orders where id = p_po for update;
  if exists (select 1 from bapb where po_id = p_po) or exists (select 1 from payments where po_id = p_po) then
    raise exception 'PO yang sudah ada BAPB atau pembayaran tidak bisa dibatalkan';
  end if;
  update purchase_orders set status = 'cancelled' where id = p_po;
  perform log_status('po', p_po, po.status, 'cancelled', p_note);
  perform recompute_po_irs(p_po);
end $$;

-- ---------- BAPB -------------------------------------------------------
-- p_items: [{"po_item_id":1,"qty_received":2,"condition":"baik"}, ...]
create or replace function public.create_bapb(p_po bigint, p_date date, p_notes text, p_items jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare po purchase_orders; v_bapb bigint; it jsonb; r record; v_qty numeric; v_bi bigint;
begin
  select * into po from purchase_orders where id = p_po;
  if not found or po.status <> 'issued' then raise exception 'BAPB hanya untuk PO yang sudah terbit'; end if;
  if jsonb_array_length(coalesce(p_items,'[]')) = 0 then raise exception 'BAPB belum punya baris'; end if;
  insert into bapb(bapb_no, po_id, received_date, notes) values (next_doc_no('BAPB'), p_po, coalesce(p_date, current_date), p_notes)
  returning id into v_bapb;
  for it in select * from jsonb_array_elements(p_items) loop
    select pi.id, pi.qty, ii.item_name, ii.item_type, ii.est_price, pi.unit_price, h.requester_id,
           coalesce((select sum(qty_received) from bapb_items where po_item_id = pi.id), 0) as got
      into r from po_items pi join ir_items ii on ii.id = pi.ir_item_id join ir_headers h on h.id = ii.ir_id
     where pi.id = (it->>'po_item_id')::bigint and pi.po_id = p_po;
    if not found then raise exception 'Baris PO tidak ditemukan'; end if;
    if r.requester_id <> auth.uid() and not (has_role('procurement') or has_role('ws') or has_role('admin')) then
      raise exception 'BAPB untuk % hanya bisa dibuat oleh pengajunya', r.item_name;
    end if;
    v_qty := (it->>'qty_received')::numeric;
    if v_qty <= 0 or v_qty > r.qty - r.got then raise exception 'Qty diterima untuk % melebihi sisa (%)', r.item_name, r.qty - r.got; end if;
    insert into bapb_items(bapb_id, po_item_id, qty_received, condition)
    values (v_bapb, r.id, v_qty, coalesce(nullif(it->>'condition',''), 'baik')) returning id into v_bi;
    if r.item_type <> 'konsumtif' then
      insert into assets(bapb_item_id, asset_type, name, qty, acquisition_value, acquisition_date)
      values (v_bi, r.item_type, r.item_name, v_qty, v_qty * r.unit_price, coalesce(p_date, current_date));
    end if;
  end loop;
  perform log_status('bapb', v_bapb, null, 'created', null);
  perform recompute_po_irs(p_po);
  return v_bapb;
end $$;

-- ---------- Aset: WS beri nomor, Accounting input ERP ------------------
create or replace function public.record_asset_ws(p_asset bigint, p_asset_no text, p_location text, p_pic text, p_condition text) returns void
language plpgsql security definer set search_path = public as $$
declare a assets; v_ir bigint;
begin
  if not has_role('ws') then raise exception 'Hanya WS yang mencatat nomor aset'; end if;
  if coalesce(trim(p_asset_no),'') = '' then raise exception 'Nomor aset wajib diisi'; end if;
  select * into a from assets where id = p_asset for update;
  update assets set asset_no = trim(p_asset_no), location = p_location, pic_name = p_pic, condition = p_condition,
    ws_recorded_by = coalesce(ws_recorded_by, auth.uid()), ws_recorded_at = coalesce(ws_recorded_at, now())
  where id = p_asset;
  perform log_status('asset', p_asset, a.asset_no, trim(p_asset_no), 'Nomor aset WS');
  if a.bapb_item_id is not null then
    select ii.ir_id into v_ir from bapb_items bi join po_items pi on pi.id = bi.po_item_id join ir_items ii on ii.id = pi.ir_item_id where bi.id = a.bapb_item_id;
    perform recompute_ir_status(v_ir);
  end if;
end $$;

create or replace function public.create_manual_asset(p_type text, p_name text, p_asset_no text, p_location text, p_pic text,
  p_condition text, p_value numeric, p_date date, p_notes text) returns bigint
language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  if not has_role('ws') then raise exception 'Hanya WS yang mengelola register aset'; end if;
  insert into assets(asset_type, name, asset_no, location, pic_name, condition, acquisition_value, acquisition_date, notes, ws_recorded_by, ws_recorded_at)
  values (p_type, p_name, nullif(trim(p_asset_no),''), p_location, p_pic, p_condition, p_value, p_date, p_notes, auth.uid(), now())
  returning id into v_id;
  perform log_status('asset', v_id, null, 'manual', null);
  return v_id;
end $$;

create or replace function public.record_asset_erp(p_asset bigint, p_erp_ref text) returns void
language plpgsql security definer set search_path = public as $$
declare a assets; v_ir bigint;
begin
  if not has_role('accounting') then raise exception 'Hanya Accounting yang mencatat input ERP'; end if;
  select * into a from assets where id = p_asset for update;
  if a.asset_type <> 'aset_on_bs' then raise exception 'Aset Off Balance Sheet tidak diinput ke ERP'; end if;
  if a.asset_no is null then raise exception 'WS belum memberi nomor aset'; end if;
  if coalesce(trim(p_erp_ref),'') = '' then raise exception 'Referensi ERP wajib diisi'; end if;
  update assets set erp_ref = trim(p_erp_ref), erp_recorded_by = auth.uid(), erp_recorded_at = now() where id = p_asset;
  perform log_status('asset', p_asset, a.erp_ref, trim(p_erp_ref), 'Input ERP');
  if a.bapb_item_id is not null then
    select ii.ir_id into v_ir from bapb_items bi join po_items pi on pi.id = bi.po_item_id join ir_items ii on ii.id = pi.ir_item_id where bi.id = a.bapb_item_id;
    perform recompute_ir_status(v_ir);
  end if;
end $$;

-- ---------- Pembayaran (3-way match, uang muka, termin) ----------------
create or replace function public.record_payment(p_po bigint, p_kind text, p_amount numeric, p_pay_date date,
  p_invoice_no text, p_invoice_date date, p_bapb bigint, p_note text, p_proof text default null) returns bigint
language plpgsql security definer set search_path = public as $$
declare s v_po_summary; v_id bigint; v_open int; v_recv_all boolean;
begin
  if not has_role('finance') then raise exception 'Hanya Finance yang mencatat pembayaran'; end if;
  select * into s from v_po_summary where id = p_po;
  if not found or s.status <> 'issued' then raise exception 'Pembayaran hanya untuk PO yang sudah terbit'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Nilai bayar harus lebih dari 0'; end if;
  if s.paid + p_amount > s.total then raise exception 'Total pembayaran melebihi nilai PO (sisa %)', s.total - s.paid; end if;

  if p_kind <> 'down_payment' then
    -- 3-way match: PO + BAPB + invoice vendor
    if coalesce(trim(p_invoice_no),'') = '' then raise exception 'Nomor invoice vendor wajib diisi'; end if;
    if p_bapb is null or not exists (select 1 from bapb where id = p_bapb and po_id = p_po) then
      raise exception 'Pilih BAPB dari PO ini';
    end if;
    if s.paid + p_amount > s.received_value then
      raise exception 'Pembayaran melebihi nilai barang yang sudah diterima (%)', s.received_value - s.paid;
    end if;
    select count(*) into v_open from assets a join bapb_items bi on bi.id = a.bapb_item_id
      join po_items pi on pi.id = bi.po_item_id
     where pi.po_id = p_po and (a.asset_no is null or (a.asset_type = 'aset_on_bs' and a.erp_ref is null));
    if v_open > 0 then raise exception 'Masih ada % aset dari PO ini yang belum selesai dicatat (WS / ERP)', v_open; end if;
  end if;
  if p_kind = 'settlement' then
    select bool_and(coalesce((select sum(qty_received) from bapb_items where po_item_id = pi.id), 0) >= pi.qty)
      into v_recv_all from po_items pi where pi.po_id = p_po;
    if not v_recv_all then raise exception 'Pelunasan hanya setelah semua barang PO diterima'; end if;
    if s.paid + p_amount <> s.total then raise exception 'Pelunasan harus sama dengan sisa tagihan (%)', s.total - s.paid; end if;
  end if;

  insert into payments(po_id, kind, amount, pay_date, invoice_no, invoice_date, bapb_id, note, proof_path)
  values (p_po, p_kind, p_amount, coalesce(p_pay_date, current_date), nullif(trim(p_invoice_no),''), p_invoice_date, p_bapb, p_note, p_proof)
  returning id into v_id;
  perform log_status('payment', v_id, null, p_kind, 'PO ' || s.po_no || ': ' || p_amount);
  perform recompute_po_irs(p_po);
  return v_id;
end $$;

-- ---------- Row Level Security ---------------------------------------
alter table public.departments enable row level security;
alter table public.positions enable row level security;
alter table public.profiles enable row level security;
alter table public.vendors enable row level security;
alter table public.item_categories enable row level security;
alter table public.approval_rules enable row level security;
alter table public.approval_rule_steps enable row level security;
alter table public.doc_counters enable row level security;
alter table public.ir_headers enable row level security;
alter table public.ir_items enable row level security;
alter table public.ir_approvals enable row level security;
alter table public.purchase_orders enable row level security;
alter table public.po_items enable row level security;
alter table public.bapb enable row level security;
alter table public.bapb_items enable row level security;
alter table public.assets enable row level security;
alter table public.payments enable row level security;
alter table public.status_logs enable row level security;
alter table public.attachments enable row level security;

-- master data: semua user login bisa baca, admin yang mengubah (vendor juga Procurement)
create policy read_all on public.departments for select to authenticated using (true);
create policy admin_write on public.departments for all to authenticated using (has_role('admin')) with check (has_role('admin'));
create policy read_all on public.positions for select to authenticated using (true);
create policy admin_write on public.positions for all to authenticated using (has_role('admin')) with check (has_role('admin'));
create policy read_all on public.profiles for select to authenticated using (true);
create policy admin_write on public.profiles for update to authenticated using (has_role('admin')) with check (has_role('admin'));
create policy read_all on public.vendors for select to authenticated using (true);
create policy staff_write on public.vendors for all to authenticated
  using (has_role('admin') or has_role('procurement')) with check (has_role('admin') or has_role('procurement'));
create policy read_all on public.item_categories for select to authenticated using (true);
create policy admin_write on public.item_categories for all to authenticated using (has_role('admin')) with check (has_role('admin'));
create policy read_all on public.approval_rules for select to authenticated using (true);
create policy admin_write on public.approval_rules for all to authenticated using (has_role('admin')) with check (has_role('admin'));
create policy read_all on public.approval_rule_steps for select to authenticated using (true);
create policy admin_write on public.approval_rule_steps for all to authenticated using (has_role('admin')) with check (has_role('admin'));

-- IR: pengaju mengelola draft sendiri; status hanya lewat fungsi
create policy ir_read on public.ir_headers for select to authenticated using (can_view_ir(id));
create policy ir_insert on public.ir_headers for insert to authenticated
  with check (requester_id = auth.uid() and status = 'draft' and ir_no is null and approval_round = 0);
create policy ir_update on public.ir_headers for update to authenticated
  using (requester_id = auth.uid() and status in ('draft','revision'))
  with check (requester_id = auth.uid() and status in ('draft','revision'));
create policy ir_delete on public.ir_headers for delete to authenticated
  using (requester_id = auth.uid() and status = 'draft' and ir_no is null);
revoke update on public.ir_headers from authenticated, anon;
grant update (purpose, needed_date, notes) on public.ir_headers to authenticated;

create policy item_read on public.ir_items for select to authenticated using (can_view_ir(ir_id));
create policy item_write on public.ir_items for all to authenticated
  using (exists (select 1 from ir_headers h where h.id = ir_id and h.requester_id = auth.uid() and h.status in ('draft','revision')))
  with check (exists (select 1 from ir_headers h where h.id = ir_id and h.requester_id = auth.uid() and h.status in ('draft','revision')));

create policy appr_read on public.ir_approvals for select to authenticated using (can_view_ir(ir_id));
create policy po_read on public.purchase_orders for select to authenticated using (can_view_po(id));
create policy poi_read on public.po_items for select to authenticated using (can_view_po(po_id));
create policy bapb_read on public.bapb for select to authenticated using (can_view_po(po_id));
create policy bapbi_read on public.bapb_items for select to authenticated
  using (exists (select 1 from bapb b where b.id = bapb_id and can_view_po(b.po_id)));
create policy asset_read on public.assets for select to authenticated using (
  is_staff() or exists (select 1 from bapb_items bi join po_items pi on pi.id = bi.po_item_id
    join ir_items ii on ii.id = pi.ir_item_id join ir_headers h on h.id = ii.ir_id
    where bi.id = bapb_item_id and h.requester_id = auth.uid()));
create policy pay_read on public.payments for select to authenticated using (can_view_po(po_id));
create policy log_read on public.status_logs for select to authenticated using (
  case entity when 'ir' then can_view_ir(entity_id) else is_staff() end);
create policy att_read on public.attachments for select to authenticated using (can_view_ir(ir_id));
create policy att_insert on public.attachments for insert to authenticated
  with check (uploaded_by = auth.uid() and can_view_ir(ir_id));
create policy att_delete on public.attachments for delete to authenticated using (uploaded_by = auth.uid());

-- fungsi internal tidak dipanggil langsung dari aplikasi
revoke execute on function public.next_doc_no(text), public.log_status(text,bigint,text,text,text),
  public.recompute_ir_status(bigint), public.recompute_po_irs(bigint), public.handle_new_user()
  from public, anon, authenticated;
revoke execute on all functions in schema public from anon;

-- ---------- Data awal ---------------------------------------------------
insert into public.positions(name, level) values
  ('Staf', 1), ('Supervisor', 2), ('Manager', 3), ('Kepala Departemen', 4), ('Direktur', 5);
insert into public.departments(code, name, is_ws) values
  ('WS', 'Work Space', true), ('PROC', 'Procurement', false), ('ACC', 'Accounting', false),
  ('FIN', 'Finance', false), ('IT', 'IT', false);
insert into public.item_categories(name, default_type) values
  ('ATK', 'konsumtif'), ('Konsumsi', 'konsumtif'), ('Sparepart', 'konsumtif'),
  ('Komputer & Elektronik', 'aset_on_bs'), ('Furnitur', 'aset_off_bs'), ('Kendaraan', 'aset_on_bs');
