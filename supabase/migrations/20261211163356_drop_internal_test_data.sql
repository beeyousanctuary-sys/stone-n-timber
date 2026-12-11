-- Remove our own test leads and the tracking rows created while building.
-- Data only. Safe to run again: a second run deletes nothing.
-- Does not call Stripe. Apply on project khxlznvrdtrntyrxgxde.

do $$
declare
  cutoff timestamptz := timestamptz '2026-12-11 17:00:00+00';
  n int;
  pass int;
  inserted int;
  fk record;
  rec record;
  child_pk name;
begin
  create temporary table purge_rows (
    tbl oid not null,
    pk_col name not null,
    row_id text not null,
    depth int not null,
    primary key (tbl, row_id)
  ) on commit drop;

  insert into purge_rows (tbl, pk_col, row_id, depth)
  select 'public.leads'::regclass::oid, 'id', id::text, 0
  from public.leads
  where lower(btrim(name)) in ('jay', 'poo', 'pee', 'john');

  get diagnostics n = row_count;
  raise notice 'test leads matched: %', n;

  for pass in 1..8 loop
    inserted := 0;
    for fk in
      select con.conrelid as child, con.confrelid as parent, src_col.attname as child_col
      from pg_constraint con
      join pg_attribute src_col
        on src_col.attrelid = con.conrelid
       and src_col.attnum = con.conkey[1]
      where con.contype = 'f'
        and array_length(con.conkey, 1) = 1
        and array_length(con.confkey, 1) = 1
        and con.conrelid <> con.confrelid
        and con.confrelid in (select distinct tbl from purge_rows)
    loop
      select a.attname into child_pk
      from pg_index i
      join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
      where i.indrelid = fk.child
        and i.indisprimary
        and i.indnkeyatts = 1;

      if child_pk is null then
        raise notice 'skipped % (no single-column primary key)', fk.child::regclass;
        continue;
      end if;

      execute format(
        'insert into purge_rows (tbl, pk_col, row_id, depth)
         select $1, $2, c.%I::text, p.depth + 1
         from %s c
         join purge_rows p on p.tbl = $3 and c.%I::text = p.row_id
         on conflict do nothing',
        child_pk,
        fk.child::regclass,
        fk.child_col
      ) using fk.child, child_pk, fk.parent;

      get diagnostics n = row_count;
      inserted := inserted + n;
    end loop;
    exit when inserted = 0;
  end loop;

  if to_regclass('storage.objects') is not null then
    execute $del$
      with paths as (
        select regexp_replace(path, '^/?lead-photos/', '') as name
        from public.leads l
        join purge_rows p
          on p.tbl = 'public.leads'::regclass::oid
         and p.row_id = l.id::text
        cross join lateral unnest(
          coalesce(l.photo_paths, '{}'::text[]) || array[l.concept_image_path]
        ) as path
        where path is not null and btrim(path) <> ''
      ),
      gone as (
        delete from storage.objects o
        where o.bucket_id = 'lead-photos'
          and o.name in (select name from paths)
        returning 1
      )
      select count(*)::int from gone
    $del$ into n;
    raise notice 'deleted % rows from storage.objects', n;
  end if;

  for rec in
    select tbl, pk_col, max(depth) as depth
    from purge_rows
    group by tbl, pk_col
    order by max(depth) desc, tbl::regclass::text
  loop
    execute format(
      'with gone as (
         delete from %s t
         where t.%I::text in (select row_id from purge_rows where tbl = $1)
         returning 1
       ) select count(*)::int from gone',
      rec.tbl::regclass,
      rec.pk_col
    ) into n using rec.tbl;
    raise notice 'deleted % rows from %', n, rec.tbl::regclass;
  end loop;

  if to_regclass('public.ad_visits') is not null then
    delete from public.ad_visits where lower(btrim(utm_source)) = 'test';
    get diagnostics n = row_count;
    raise notice 'deleted % rows from public.ad_visits where utm_source = test', n;

    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'ad_visits' and column_name = 'lead_id'
    ) then
      execute $del$
        with gone as (
          delete from public.ad_visits v
          where v.lead_id::text in (
            select row_id from purge_rows where tbl = 'public.leads'::regclass::oid
          )
          returning 1
        )
        select count(*)::int from gone
      $del$ into n;
      raise notice 'deleted % rows from public.ad_visits linked by lead_id', n;
    end if;
  end if;

  if to_regclass('public.brief_steps') is not null then
    delete from public.brief_steps where created_at < cutoff;
    get diagnostics n = row_count;
    raise notice 'deleted % rows from public.brief_steps created before %', n, cutoff;
  end if;

  if to_regclass('public.brief_drafts') is not null then
    delete from public.brief_drafts where created_at < cutoff;
    get diagnostics n = row_count;
    raise notice 'deleted % rows from public.brief_drafts created before %', n, cutoff;
  end if;
end $$;
