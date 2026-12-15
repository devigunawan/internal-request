\set ON_ERROR_STOP 1
-- users
insert into auth.users(id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-000000000001','admin@x.id','{"full_name":"Admin"}'),
 ('00000000-0000-0000-0000-000000000002','budi@x.id','{"full_name":"Budi"}'),
 ('00000000-0000-0000-0000-000000000003','sari@x.id','{"full_name":"Sari"}'),
 ('00000000-0000-0000-0000-000000000004','dir@x.id','{"full_name":"Direktur"}'),
 ('00000000-0000-0000-0000-000000000005','ws@x.id','{"full_name":"Wawan WS"}'),
 ('00000000-0000-0000-0000-000000000006','wsmgr@x.id','{"full_name":"Kepala WS"}'),
 ('00000000-0000-0000-0000-000000000007','proc@x.id','{"full_name":"Pras Proc"}'),
 ('00000000-0000-0000-0000-000000000008','acc@x.id','{"full_name":"Ani Acc"}'),
 ('00000000-0000-0000-0000-000000000009','fin@x.id','{"full_name":"Fina Fin"}');
select id, full_name, roles from profiles order by id;
-- admin sets up master data
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
update profiles set department_id=(select id from departments where code='IT'), position_id=(select id from positions where name='Kepala Departemen') where full_name='Sari';
update profiles set department_id=(select id from departments where code='IT'), position_id=(select id from positions where name='Direktur') where full_name='Direktur';
update profiles set department_id=(select id from departments where code='IT'), position_id=(select id from positions where name='Staf'), manager_id='00000000-0000-0000-0000-000000000003' where full_name='Budi';
update profiles set department_id=(select id from departments where code='WS'), position_id=(select id from positions where name='Kepala Departemen'), roles='{ws}' where full_name='Kepala WS';
update profiles set department_id=(select id from departments where code='WS'), position_id=(select id from positions where name='Staf'), manager_id='00000000-0000-0000-0000-000000000006', roles='{ws}' where full_name='Wawan WS';
update profiles set department_id=(select id from departments where code='PROC'), roles='{procurement}' where full_name='Pras Proc';
update profiles set department_id=(select id from departments where code='ACC'), roles='{accounting}' where full_name='Ani Acc';
update profiles set department_id=(select id from departments where code='FIN'), roles='{finance}' where full_name='Fina Fin';
insert into approval_rules(name,min_amount,max_amount) values ('Kecil',0,5000000),('Sedang',5000000.01,50000000),('Besar',50000000.01,null);
insert into approval_rule_steps(rule_id,step_no,approver_type) select id,1,'manager' from approval_rules;
insert into approval_rule_steps(rule_id,step_no,approver_type,position_id) select r.id,2,'position',(select id from positions where name='Kepala Departemen') from approval_rules r where r.name in ('Sedang','Besar');
insert into approval_rule_steps(rule_id,step_no,approver_type,position_id) select r.id,3,'position',(select id from positions where name='Direktur') from approval_rules r where r.name='Besar';
insert into vendors(name) values ('PT Vendor Satu');
reset role;

-- Budi: IR konsumtif
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000002';
insert into ir_headers(purpose) values ('ATK bulanan IT') returning id;
insert into ir_items(ir_id,item_name,qty,est_price,item_type) values (1,'Kertas A4',2,100000,'konsumtif');
-- direct status hack must fail
\set ON_ERROR_STOP 0
update ir_headers set status='approved' where id=1;
insert into ir_items(ir_id,item_name,qty,est_price,item_type) values (1,'Laptop',1,15000000,'aset_on_bs');
select submit_ir(1);
\set ON_ERROR_STOP 1
delete from ir_items where item_name='Laptop';
select submit_ir(1) as budi_submit;
select count(*) as budi_sees_ws_ir from ir_headers where id=2;
reset role;

-- Sari approves
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000003';
select decide_ir(1,'approved') as sari_decides;
reset role;

-- WS user: aset on bs + off bs, 32jt -> rule Sedang: manager (Kepala WS) + Kepala Departemen (Kepala WS -> skipped)
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000005';
insert into ir_headers(purpose) values ('Laptop dan meja tim baru');
insert into ir_items(ir_id,line_no,item_name,qty,est_price,item_type) values (2,1,'Laptop',2,15000000,'aset_on_bs'),(2,2,'Meja kerja',1,2000000,'aset_off_bs');
select submit_ir(2) as ws_submit;
select step_no, approver_id, decision from ir_approvals where ir_id=2 order by step_no;
reset role;
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000006';
select decide_ir(2,'returned','Tolong lampirkan penawaran') as wsmgr_return;
reset role;
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000005';
update ir_headers set notes='Penawaran terlampir' where id=2;
select submit_ir(2) as ws_resubmit;
reset role;
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000006';
select decide_ir(2,'approved') as wsmgr_approve;
reset role;

-- Procurement: one PO merging both IRs
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000007';
select create_po(1, current_date, 'gabungan', '[{"ir_item_id":1,"qty":2,"unit_price":95000},{"ir_item_id":3,"qty":2,"unit_price":14000000},{"ir_item_id":4,"qty":1,"unit_price":2100000}]') as po;
\set ON_ERROR_STOP 0
select create_po(1, current_date, 'dobel', '[{"ir_item_id":1,"qty":1,"unit_price":95000}]');
\set ON_ERROR_STOP 1
select issue_po(1);
select id, status from ir_headers order by id;
reset role;

-- Finance DP
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000009';
select record_payment(1,'down_payment',10000000,current_date,null,null,null,'DP 10jt') as dp;
reset role;

-- BAPB: Budi ATK, WS laptop 1 + meja
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000002';
\set ON_ERROR_STOP 0
select create_bapb(1, current_date, null, '[{"po_item_id":2,"qty_received":1}]');
\set ON_ERROR_STOP 1
select create_bapb(1, current_date, null, '[{"po_item_id":1,"qty_received":2}]') as bapb_budi;
reset role;
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000005';
select create_bapb(1, current_date, null, '[{"po_item_id":2,"qty_received":1},{"po_item_id":3,"qty_received":1}]') as bapb_ws;
select id, status from ir_headers order by id;
reset role;

set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000009';
\set ON_ERROR_STOP 0
select record_payment(1,'termin',5000000,current_date,'INV-1',current_date,2,'termin 1 (harus gagal: aset belum dicatat)');
\set ON_ERROR_STOP 1
reset role;
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000005';
select id, asset_type, name from assets order by id;
select record_asset_ws(1,'WS-LAP-001','Lt 2','Budi','baik');
select record_asset_ws(2,'WS-MEJ-001','Lt 2','Budi','baik');
reset role;
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000008';
\set ON_ERROR_STOP 0
select record_asset_erp(2,'QAD-X');
\set ON_ERROR_STOP 1
select record_asset_erp(1,'QAD-FA-0001');
reset role;
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000009';
select * from v_po_summary;
select record_payment(1,'termin',6290000,current_date,'INV-1',current_date,2,'termin 1') as termin;
reset role;
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000005';
select create_bapb(1, current_date, null, '[{"po_item_id":2,"qty_received":1}]') as bapb_ws2;
select record_asset_ws(3,'WS-LAP-002','Lt 2','Wawan','baik');
reset role;
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000008';
select record_asset_erp(3,'QAD-FA-0002');
reset role;
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000009';
select record_payment(1,'settlement',14000000,current_date,'INV-2',current_date,3,'lunas') as lunas;
select id, ir_no, status from ir_headers order by id;
select * from v_po_summary;
reset role;
select entity, entity_id, from_status, to_status, note from status_logs order by id;
