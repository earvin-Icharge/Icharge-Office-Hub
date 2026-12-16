-- Database test for version 1.0.23 (owner's request and answers of 16 Dec 2026): client projects and the done-deal step.
-- Run:  bash scripts/db-test.sh scripts/db-tests/client-projects.sql   (before the migration is applied: PRE=supabase/migrations/20261216000071_client_projects.sql)
-- It runs inside a trial that is always undone, so live data and real inboxes are untouched. TEST- accounts only.
-- Projects, clients and contracts have no number counters, so nothing real is used up. Every made-up name starts with "TEST deal".
do $$
declare ldr uuid; stf uuid; mgr uuid; cs uuid;
  p_cli uuid; p_nor uuid; p_two uuid; p_three uuid; p_scr uuid; c_new uuid; c_other uuid; got_id uuid;
  r text := ''; e text; n int; m int; k int; got text; pr public.projects; c public.clients; ct public.contracts;
  n_clients int; n_real_kind int;
  won jsonb := '{"won": true, "name": "TEST deal Mall One", "type": "mall", "contact_name": "TEST Contact", "contact_phone": "0917 000 0000", "amount": "150000.50", "start_date": "2027-01-01", "end_date": "2027-12-31", "kiosks": ["test-k1", "TEST-K2", " test-k1 "]}';
begin
  select id into ldr from public.profiles where employee_id = 'TEST-LDR';
  select id into stf from public.profiles where employee_id = 'TEST-STF';
  select id into mgr from public.profiles where employee_id = 'TEST-MGR';
  select id into cs from public.profiles where employee_id = 'TEST-CS';
  update public.profiles set active = true where id in (ldr, stf, mgr, cs);                    -- only inside this trial run
  select count(*) into n_clients from public.clients;
  select count(*) into n_real_kind from public.projects where kind <> 'normal' and name not like 'TEST deal%';

  -- P0 the rule may be called by a signed-in person, not by a visitor
  e := has_function_privilege('authenticated', 'public.close_client_project(uuid, jsonb)', 'execute')::text || ' / ' || has_function_privilege('anon', 'public.close_client_project(uuid, jsonb)', 'execute')::text;
  r := r || E'\nP0 may use the done-deal step, signed-in person / visitor: ' || e || case when e = 'true / false' then '' else ' (BAD, want true / false)' end;

  -- P1 a client project belongs to iCharge or iScreen
  perform set_config('request.jwt.claims', json_build_object('sub', stf, 'role', 'authenticated')::text, true);
  begin perform public.save_project(null, jsonb_build_object('name', 'TEST deal company', 'business', 'company', 'kind', 'client')); r := r || E'\nP1 a client project for "Company": saved (BAD)';
  exception when others then r := r || E'\nP1 a client project for "Company" is refused: ' || sqlerrm || case when sqlerrm = 'A client project belongs to iCharge or iScreen. Choose one of the two.' then '' else ' (BAD)' end; end;
  begin perform public.save_project(null, jsonb_build_object('name', 'TEST deal odd kind', 'business', 'icharge', 'kind', 'something')); r := r || E'\nP1 an unknown kind: saved (BAD)';
  exception when others then r := r || E'\nP1 an unknown kind is refused: ' || sqlerrm || case when sqlerrm = 'Choose: client project or normal project.' then '' else ' (BAD)' end; end;

  -- P2 a new client project asked for as Done is saved as Active (the done-deal step finishes it); a normal one can be Done at once;
  --    a project saved without a kind (the older pages) is a normal project
  p_cli := public.save_project(null, jsonb_build_object('name', 'TEST deal project one', 'business', 'icharge', 'kind', 'client', 'status', 'done'));
  select * into pr from public.projects where id = p_cli;
  r := r || E'\nP2 new client project asked as Done, kind / status / owner is Test Staff: ' || pr.kind || ' / ' || pr.status || ' / ' || (pr.owner_id = stf)::text || case when pr.kind = 'client' and pr.status = 'active' and pr.owner_id = stf then '' else ' (BAD, want client / active / true)' end;
  p_nor := public.save_project(null, jsonb_build_object('name', 'TEST deal normal project', 'business', 'company', 'kind', 'normal', 'status', 'done'));
  select * into pr from public.projects where id = p_nor;
  r := r || E'\nP2 new normal project asked as Done, kind / status / answer: ' || pr.kind || ' / ' || pr.status || ' / ' || coalesce(pr.deal, 'none') || case when pr.kind = 'normal' and pr.status = 'done' and pr.deal is null then '' else ' (BAD, want normal / done / none)' end;
  got_id := public.save_project(null, jsonb_build_object('name', 'TEST deal no kind sent', 'business', 'iscreen'));
  select kind into got from public.projects where id = got_id;
  r := r || E'\nP2 a project saved without a kind: ' || got || case when got = 'normal' then '' else ' (BAD, want normal)' end;

  -- P3 moving a client project: not to Done; anywhere else is fine. Editing it with "Done" keeps the status it had.
  begin perform public.set_project_status(p_cli, 'done'); r := r || E'\nP3 moving a client project to Done: moved (BAD)';
  exception when others then r := r || E'\nP3 moving a client project to Done is refused: ' || sqlerrm || case when sqlerrm = 'This is a client project. Use "Finish project" and answer: done deal or not?' then '' else ' (BAD)' end; end;
  perform public.set_project_status(p_cli, 'on_hold');
  perform public.save_project(p_cli, jsonb_build_object('name', 'TEST deal project one', 'business', 'icharge', 'kind', 'client', 'status', 'done'));
  select status into got from public.projects where id = p_cli;
  r := r || E'\nP3 moved to On hold, then edited with "Done": ' || got || case when got = 'on_hold' then '' else ' (BAD, want on_hold)' end;
  perform public.save_project(p_cli, jsonb_build_object('name', 'TEST deal project one', 'business', 'icharge'));
  select kind into got from public.projects where id = p_cli;
  r := r || E'\nP3 edited without a kind (the older pages), kind stays: ' || got || case when got = 'client' then '' else ' (BAD, want client)' end;
  begin perform public.save_project(p_nor, jsonb_build_object('name', 'TEST deal normal project', 'business', 'icharge', 'kind', 'client')); r := r || E'\nP3 a finished normal project turned into a client project: saved (BAD)';
  exception when others then r := r || E'\nP3 a finished normal project turned into a client project is refused: ' || sqlerrm || case when sqlerrm = 'Move the project out of Done before changing between client project and normal project.' then '' else ' (BAD)' end; end;

  -- P4 who may use the done-deal step, and on what
  perform set_config('request.jwt.claims', json_build_object('sub', cs, 'role', 'authenticated')::text, true);
  begin perform public.close_client_project(p_cli, '{"won": false, "reason": "TEST not allowed"}'); r := r || E'\nP4 somebody else finishing the project: accepted (BAD)';
  exception when others then r := r || E'\nP4 somebody else finishing the project is refused: ' || sqlerrm || case when sqlerrm = 'Only the project owner, their Manager or a Leader can finish this project.' then '' else ' (BAD)' end; end;
  perform set_config('request.jwt.claims', json_build_object('sub', stf, 'role', 'authenticated')::text, true);
  begin perform public.close_client_project(p_nor, '{"won": false, "reason": "TEST normal project"}'); r := r || E'\nP4 the step on a normal project: accepted (BAD)';
  exception when others then r := r || E'\nP4 the step on a normal project is refused: ' || sqlerrm || case when sqlerrm = 'Only a client project has the done-deal step.' then '' else ' (BAD)' end; end;
  begin perform public.close_client_project(p_cli, '{}'); r := r || E'\nP4 no answer given: accepted (BAD)';
  exception when others then r := r || E'\nP4 no answer given is refused: ' || sqlerrm || case when sqlerrm = 'Answer the question first: is it a done deal or not?' then '' else ' (BAD)' end; end;

  -- P5 no deal: a reason is asked; the project is Done with the answer; nothing goes to Clients
  begin perform public.close_client_project(p_cli, '{"won": false, "reason": " x "}'); r := r || E'\nP5 no deal without a reason: accepted (BAD)';
  exception when others then r := r || E'\nP5 no deal without a reason is refused: ' || sqlerrm || case when sqlerrm = 'Say in a few words why it is not a deal (3 to 500 letters).' then '' else ' (BAD)' end; end;
  got_id := public.close_client_project(p_cli, '{"won": false, "reason": "  TEST the client chose another supplier  "}');
  select * into pr from public.projects where id = p_cli;
  r := r || E'\nP5 no deal, status / answer / reason / answered by Test Staff / client linked: ' || pr.status || ' / ' || pr.deal || ' / ' || pr.deal_note || ' / ' || (pr.deal_by = stf and pr.deal_at is not null)::text || ' / ' || (pr.client_id is not null or got_id is not null)::text
       || case when pr.status = 'done' and pr.deal = 'lost' and pr.deal_note = 'TEST the client chose another supplier' and pr.deal_by = stf and pr.client_id is null and got_id is null then '' else ' (BAD)' end;
  select count(*) into n from public.clients;
  r := r || E'\nP5 clients added by "no deal": ' || (n - n_clients) || case when n = n_clients then '' else ' (BAD, want 0)' end;
  begin perform public.close_client_project(p_cli, '{"won": false, "reason": "TEST again"}'); r := r || E'\nP5 answering a finished project again: accepted (BAD)';
  exception when others then r := r || E'\nP5 answering a finished project again is refused: ' || sqlerrm || case when sqlerrm = 'This project is already finished.' then '' else ' (BAD)' end; end;

  -- P6 reopened: the project leaves Done, the old answer is kept until the step is answered again
  perform public.set_project_status(p_cli, 'active');
  select * into pr from public.projects where id = p_cli;
  r := r || E'\nP6 reopened, status / old answer kept: ' || pr.status || ' / ' || coalesce(pr.deal, 'none') || case when pr.status = 'active' and pr.deal = 'lost' then '' else ' (BAD, want active / lost)' end;

  -- P7 done deal: what must be filled in
  begin perform public.close_client_project(p_cli, won - 'type'); r := r || E'\nP7 no client type: accepted (BAD)';
  exception when others then r := r || E'\nP7 no client type is refused: ' || sqlerrm || case when sqlerrm = 'Choose the client type.' then '' else ' (BAD)' end; end;
  begin perform public.close_client_project(p_cli, won || '{"contact_name": " "}'); r := r || E'\nP7 no contact person: accepted (BAD)';
  exception when others then r := r || E'\nP7 no contact person is refused: ' || sqlerrm || case when sqlerrm = 'Type the contact person.' then '' else ' (BAD)' end; end;
  begin perform public.close_client_project(p_cli, won - 'end_date'); r := r || E'\nP7 no contract end date: accepted (BAD)';
  exception when others then r := r || E'\nP7 no contract end date is refused: ' || sqlerrm || case when sqlerrm = 'Pick the contract start and end dates.' then '' else ' (BAD)' end; end;
  begin perform public.close_client_project(p_cli, won || '{"end_date": "2026-12-31"}'); r := r || E'\nP7 end before start: accepted (BAD)';
  exception when others then r := r || E'\nP7 end before start is refused: ' || sqlerrm || case when sqlerrm = 'The contract end date cannot be before its start date.' then '' else ' (BAD)' end; end;
  begin perform public.close_client_project(p_cli, won || '{"amount": "-1"}'); r := r || E'\nP7 an amount below zero: accepted (BAD)';
  exception when others then r := r || E'\nP7 an amount below zero is refused: ' || sqlerrm || case when sqlerrm = 'The deal amount cannot be below zero.' then '' else ' (BAD)' end; end;
  begin perform public.close_client_project(p_cli, won || '{"name": " "}'); r := r || E'\nP7 no client name: accepted (BAD)';
  exception when others then r := r || E'\nP7 no client name is refused: ' || sqlerrm || case when sqlerrm = 'Type the client''s name (2 to 160 letters).' then '' else ' (BAD)' end; end;
  select status into got from public.projects where id = p_cli;
  r := r || E'\nP7 after the refusals the project is still: ' || got || case when got = 'active' then '' else ' (BAD, want active)' end;

  -- P8 done deal by a Leader: the client is on the Clients page as Active, owned by the project's owner, with contract and Kiosks
  perform set_config('request.jwt.claims', json_build_object('sub', ldr, 'role', 'authenticated')::text, true);
  k := 1;                                                                    -- the owner is told, because somebody else finished it
  c_new := public.close_client_project(p_cli, won);
  select * into pr from public.projects where id = p_cli;
  select * into c from public.clients where id = c_new;
  r := r || E'\nP8 done deal, project status / answer / old reason cleared / linked to the new client: ' || pr.status || ' / ' || pr.deal || ' / ' || (pr.deal_note is null)::text || ' / ' || (pr.client_id = c_new)::text
       || case when pr.status = 'done' and pr.deal = 'won' and pr.deal_note is null and pr.client_id = c_new then '' else ' (BAD)' end;
  r := r || E'\nP8 the client, name / type / business / status / contact / phone: ' || c.name || ' / ' || c.type || ' / ' || c.business || ' / ' || c.status || ' / ' || c.contact_name || ' / ' || c.contact_phone
       || case when c.name = 'TEST deal Mall One' and c.type = 'mall' and c.business::text = 'icharge' and c.status = 'active' and c.contact_name = 'TEST Contact' and c.contact_phone = '0917 000 0000' then '' else ' (BAD)' end;
  r := r || E'\nP8 the client, account owner is the project''s owner / key account: ' || (c.owner_id = stf)::text || ' / ' || c.is_key_account::text || case when c.owner_id = stf and not c.is_key_account then '' else ' (BAD, want true / false)' end;
  select count(*) into n from public.contracts where client_id = c_new;
  select * into ct from public.contracts where client_id = c_new;
  r := r || E'\nP8 contracts / start / end / amount / renews by itself: ' || n || ' / ' || ct.start_date || ' / ' || ct.end_date || ' / ' || ct.amount || ' / ' || ct.auto_renew::text
       || case when n = 1 and ct.start_date = date '2027-01-01' and ct.end_date = date '2027-12-31' and ct.amount = 150000.50 and not ct.auto_renew then '' else ' (BAD)' end;
  select string_agg(kiosk_id, ',' order by kiosk_id) into got from public.client_kiosks where client_id = c_new;
  r := r || E'\nP8 Kiosks (capitals, each once): ' || coalesce(got, 'none') || case when got = 'TEST-K1,TEST-K2' then '' else ' (BAD, want TEST-K1,TEST-K2)' end;
  select count(*) filter (where profile_id = stf), count(*) filter (where profile_id <> stf) into n, m from public.notifications where entity_id = c_new and kind = 'client_owner';
  r := r || E'\nP8 "done deal" notices to the account owner / to anybody else: ' || n || ' / ' || m || case when n = k and m = 0 then '' else ' (BAD, want ' || k || ' / 0)' end;
  select deal_by = ldr into e from public.projects where id = p_cli;
  r := r || E'\nP8 answered by Test Leader: ' || e || case when e = 'true' then '' else ' (BAD)' end;
  if k = 1 then
    select title || ' | ' || body into got from public.notifications where entity_id = c_new and kind = 'client_owner';
    r := r || E'\nP8 the notice says: ' || got || case when got = 'Done deal: TEST deal Mall One is on your Clients page | From the project: TEST deal project one' then '' else ' (BAD)' end;
  end if;

  -- P9 the same client name again (other capitals) is refused for a new client
  perform set_config('request.jwt.claims', json_build_object('sub', stf, 'role', 'authenticated')::text, true);
  p_two := public.save_project(null, jsonb_build_object('name', 'TEST deal project two', 'business', 'icharge', 'kind', 'client'));
  begin perform public.close_client_project(p_two, won || '{"name": "test DEAL mall one"}'); r := r || E'\nP9 a second new client with the same name: accepted (BAD)';
  exception when others then r := r || E'\nP9 a second new client with the same name is refused: ' || sqlerrm || case when sqlerrm = 'A client with this name is already on the Clients page. Choose it under "Existing client", or change the name.' then '' else ' (BAD)' end; end;

  -- P10 an existing client: its boxes are saved as shown, it is Active, it gets one more contract; no amount typed stays empty (not 0)
  update public.clients set status = 'ended' where id = c_new;
  got_id := public.close_client_project(p_two, jsonb_build_object('won', true, 'client_id', c_new, 'type', 'advertiser', 'contact_name', 'TEST Contact Two', 'contact_phone', '', 'amount', '',
                                                                  'start_date', '2028-01-01', 'end_date', '2028-06-30', 'kiosks', jsonb_build_array('TEST-K3')));
  select * into c from public.clients where id = c_new;
  select count(*), count(*) filter (where amount is null), count(*) filter (where amount = 0) into n, m, k from public.contracts where client_id = c_new;
  r := r || E'\nP10 existing client, same client returned / name unchanged / type / status / contact / phone empty: ' || (got_id = c_new)::text || ' / ' || (c.name = 'TEST deal Mall One')::text || ' / ' || c.type || ' / ' || c.status || ' / ' || c.contact_name || ' / ' || (c.contact_phone is null)::text
       || case when got_id = c_new and c.name = 'TEST deal Mall One' and c.type = 'advertiser' and c.status = 'active' and c.contact_name = 'TEST Contact Two' and c.contact_phone is null then '' else ' (BAD)' end;
  r := r || E'\nP10 contracts now / with no amount / with amount 0: ' || n || ' / ' || m || ' / ' || k || case when n = 2 and m = 1 and k = 0 then '' else ' (BAD, want 2 / 1 / 0)' end;
  select string_agg(kiosk_id, ',' order by kiosk_id) into got from public.client_kiosks where client_id = c_new;
  r := r || E'\nP10 Kiosks as shown in the step: ' || coalesce(got, 'none') || case when got = 'TEST-K3' then '' else ' (BAD, want TEST-K3)' end;
  select count(*) into n from public.clients where name ilike 'TEST deal%';
  r := r || E'\nP10 made-up clients in all: ' || n || case when n = 1 then '' else ' (BAD, want 1)' end;
  select (client_id = c_new)::text into e from public.projects where id = p_two;
  r := r || E'\nP10 second project linked to the client: ' || e || case when e = 'true' then '' else ' (BAD, want true)' end;

  -- P10b a client of the other business cannot be chosen (the project is iScreen, the client iCharge)
  p_scr := public.save_project(null, jsonb_build_object('name', 'TEST deal project screen', 'business', 'iscreen', 'kind', 'client'));
  select status into e from public.projects where id = p_scr;                -- read, not typed: what a new project starts as
  begin perform public.close_client_project(p_scr, (won - 'name') || jsonb_build_object('client_id', c_new)); r := r || E'\nP10b choosing a client of the other business: accepted (BAD)';
  exception when others then r := r || E'\nP10b choosing a client of the other business is refused: ' || sqlerrm || case when sqlerrm = 'This client belongs to the other business. Choose a client of the same business as the project.' then '' else ' (BAD)' end; end;
  select status || ' / ' || (select count(*) from public.contracts where client_id = c_new) into got from public.projects where id = p_scr;
  r := r || E'\nP10b that project''s status / the client''s contracts: ' || got || case when got = e || ' / 2' and e <> 'done' then '' else ' (BAD, want ' || e || ' / 2)' end;

  -- P11 a client the person may not edit cannot be chosen
  insert into public.clients (name, type, business, owner_id, contact_name, contact_phone, status, is_key_account, created_by)
  values ('TEST deal other owner', 'sme', 'icharge', ldr, null, null, 'prospect', false, ldr) returning id into c_other;
  p_three := public.save_project(null, jsonb_build_object('name', 'TEST deal project three', 'business', 'icharge', 'kind', 'client'));
  begin perform public.close_client_project(p_three, (won - 'name') || jsonb_build_object('client_id', c_other)); r := r || E'\nP11 choosing somebody else''s client: accepted (BAD)';
  exception when others then r := r || E'\nP11 choosing somebody else''s client is refused: ' || sqlerrm || case when sqlerrm = 'You cannot update this client. Ask its account owner or a Leader.' then '' else ' (BAD)' end; end;
  select status || ' / ' || type into got from public.clients where id = c_other;
  r := r || E'\nP11 that client is unchanged: ' || got || case when got = 'prospect / sme' then '' else ' (BAD, want prospect / sme)' end;

  -- P11b the "Existing client" list: own clients of the same business only; none for a project the person may not finish; not for a visitor
  select string_agg(x.name, ',' order by x.name) into got from public.clients_for_project(p_three) x;
  r := r || E'\nP11b list for an iCharge project of Test Staff: ' || coalesce(got, 'none') || case when got = 'TEST deal Mall One' then '' else ' (BAD, want TEST deal Mall One)' end;
  select count(*) into n from public.clients_for_project(p_scr);
  r := r || E'\nP11b list for an iScreen project (the made-up clients are iCharge): ' || n || case when n = 0 then '' else ' (BAD, want 0)' end;
  perform set_config('request.jwt.claims', json_build_object('sub', cs, 'role', 'authenticated')::text, true);
  select count(*) into n from public.clients_for_project(p_three);
  r := r || E'\nP11b list for somebody who may not finish the project: ' || n || case when n = 0 then '' else ' (BAD, want 0)' end;
  perform set_config('request.jwt.claims', json_build_object('sub', ldr, 'role', 'authenticated')::text, true);
  select string_agg(x.name, ',' order by x.name) into got from public.clients_for_project(p_three) x where x.name like 'TEST deal%';
  r := r || E'\nP11b list for a Leader (made-up ones): ' || coalesce(got, 'none') || case when got = 'TEST deal Mall One,TEST deal other owner' then '' else ' (BAD)' end;
  e := has_function_privilege('authenticated', 'public.clients_for_project(uuid)', 'execute')::text || ' / ' || has_function_privilege('anon', 'public.clients_for_project(uuid)', 'execute')::text;
  r := r || E'\nP11b may read that list, signed-in person / visitor: ' || e || case when e = 'true / false' then '' else ' (BAD, want true / false)' end;
  perform set_config('request.jwt.claims', json_build_object('sub', stf, 'role', 'authenticated')::text, true);

  -- P12 a finished client project cannot be turned into a normal one; the table itself refuses "Done without an answer"
  begin perform public.save_project(p_two, jsonb_build_object('name', 'TEST deal project two', 'business', 'icharge', 'kind', 'normal')); r := r || E'\nP12 a finished client project turned into a normal one: saved (BAD)';
  exception when others then r := r || E'\nP12 a finished client project turned into a normal one is refused: ' || sqlerrm || case when sqlerrm = 'Move the project out of Done before changing between client project and normal project.' then '' else ' (BAD)' end; end;
  begin update public.projects set status = 'done' where id = p_three; r := r || E'\nP12 the table lets a client project be Done without an answer (BAD)';
  exception when check_violation then r := r || E'\nP12 the table refuses a client project that is Done without an answer: yes'; end;

  -- P13 Add contract on the client page: the amount is saved; none typed stays empty
  perform set_config('request.jwt.claims', json_build_object('sub', ldr, 'role', 'authenticated')::text, true);
  got_id := public.save_contract(c_other, '{"start_date": "2027-02-01", "end_date": "2027-07-31", "amount": "9000"}');
  select amount::text into got from public.contracts where id = got_id;
  r := r || E'\nP13 contract added with an amount: ' || coalesce(got, 'empty') || case when got = '9000.00' then '' else ' (BAD, want 9000.00)' end;
  got_id := public.save_contract(c_other, '{"start_date": "2027-08-01", "end_date": "2027-12-31"}');
  select amount::text into got from public.contracts where id = got_id;
  r := r || E'\nP13 contract added without an amount (the older pages): ' || coalesce(got, 'empty') || case when got is null then '' else ' (BAD, want empty)' end;

  -- P14 real projects: none was turned into a client project by this change
  select count(*) into n from public.projects where kind <> 'normal' and name not like 'TEST deal%';
  r := r || E'\nP14 real projects that are not "normal", before / now: ' || n_real_kind || ' / ' || n || case when n = n_real_kind then '' else ' (BAD)' end;
  raise exception 'ROLLBACK-TEST-RESULTS%', r;
end $$;
