-- Final Form: answer counts per day, so rarity can lean on the last four weeks.
-- Prompts now come back every week or two; if players remember a prompt's Mythic and start giving it, it should stop
-- being rare. All-time counts (ff_counts) react too slowly, so ff_stats also returns the last 28 days as rpn / rans,
-- and the game blends them in (index.html, blend()). Additive: ff_counts and everything already recorded are untouched.
-- Safe to run more than once.

create table if not exists ff_counts_day (
  d          date not null,
  prompt_id  text not null,
  answer_key text not null,                       -- '' = runs that played this prompt that day
  n          bigint not null default 0,
  primary key (d, prompt_id, answer_key)
);
alter table ff_counts_day enable row level security;
revoke all on table ff_counts_day from anon, authenticated, public;
grant select, insert, update, delete on table ff_counts_day to service_role;

create or replace function ff_record_run(p_player text, p_ts bigint, p_day integer, p_mode text, p_score integer,
  p_rank text, p_data jsonb, p_bin integer, p_answers jsonb)
returns boolean language plpgsql as $$
declare r jsonb; inserted boolean; today date := (now() at time zone 'utc')::date;
begin
  insert into ff_runs (player, ts, day, mode, score, rank, data) values (p_player, p_ts, p_day, p_mode, p_score, p_rank, p_data)
    on conflict (player, ts) do nothing;
  get diagnostics inserted = row_count;
  if not inserted then return false; end if;
  insert into ff_bins (bin, n) values (p_bin, 1) on conflict (bin) do update set n = ff_bins.n + 1;
  for r in select * from jsonb_array_elements(coalesce(p_answers, '[]'::jsonb)) loop
    insert into ff_counts (prompt_id, answer_key, n) values (r->>'p', '', 1)
      on conflict (prompt_id, answer_key) do update set n = ff_counts.n + 1;
    insert into ff_counts_day (d, prompt_id, answer_key, n) values (today, r->>'p', '', 1)
      on conflict (d, prompt_id, answer_key) do update set n = ff_counts_day.n + 1;
    if coalesce(r->>'a', '') <> '' then
      insert into ff_counts (prompt_id, answer_key, n) values (r->>'p', r->>'a', 1)
        on conflict (prompt_id, answer_key) do update set n = ff_counts.n + 1;
      insert into ff_counts_day (d, prompt_id, answer_key, n) values (today, r->>'p', r->>'a', 1)
        on conflict (d, prompt_id, answer_key) do update set n = ff_counts_day.n + 1;
    end if;
  end loop;
  return true;
end $$;

-- same shape as before, plus rpn:{prompt:n} and rans:{prompt:{key:n}} for the last 28 days
create or replace function ff_stats(p_nbins integer default 28)
returns jsonb language sql stable as $$
  with recent as (select prompt_id, answer_key, sum(n) n from ff_counts_day
                  where d > (now() at time zone 'utc')::date - 28 group by prompt_id, answer_key)
  select jsonb_build_object(
    'n', coalesce((select sum(n) from ff_bins), 0),
    'bins', (select jsonb_agg(coalesce(b.n, 0) order by g) from generate_series(0, p_nbins - 1) g left join ff_bins b on b.bin = g),
    'pn', coalesce((select jsonb_object_agg(prompt_id, n) from ff_counts where answer_key = ''), '{}'::jsonb),
    'ans', coalesce((select jsonb_object_agg(prompt_id, m) from (
              select prompt_id, jsonb_object_agg(answer_key, n) m from ff_counts where answer_key <> '' group by prompt_id) x), '{}'::jsonb),
    'rpn', coalesce((select jsonb_object_agg(prompt_id, n) from recent where answer_key = ''), '{}'::jsonb),
    'rans', coalesce((select jsonb_object_agg(prompt_id, m) from (
              select prompt_id, jsonb_object_agg(answer_key, n) m from recent where answer_key <> '' group by prompt_id) x), '{}'::jsonb));
$$;

-- day rows older than the window are no longer read
create or replace function ff_prune() returns void language sql as $$
  delete from ff_log where at < now() - interval '30 days';
  delete from ff_rate where window_start < now() - interval '1 day';
  delete from ff_counts_day where d < (now() at time zone 'utc')::date - 35;
$$;

revoke execute on function ff_record_run(text, bigint, integer, text, integer, text, jsonb, integer, jsonb), ff_stats(integer), ff_prune() from public, anon, authenticated;
grant execute on function ff_record_run(text, bigint, integer, text, integer, text, jsonb, integer, jsonb), ff_stats(integer), ff_prune() to service_role;
