-- Who Said Go in Postgres: a copy of the sealed record, for questions in SQL.
-- Meko holds the record that decides. No rule ever reads these tables.
-- Plain SQL, no extensions. Run on PGlite and PostgreSQL 17.

create schema if not exists whosaidgo;

create table if not exists whosaidgo.records (
  record text primary key,          -- the name of the datapack in Meko
  person text not null,
  last_n int not null,              -- the last entry, kept outside Meko
  last_hash text not null
);

-- Every entry, letter by letter, with its seal. The tables below are read from it.
create table if not exists whosaidgo.entries (
  record text not null references whosaidgo.records on delete cascade,
  n int not null,
  at timestamptz not null,
  kind text not null,
  conversation text not null,       -- where this entry is in Meko
  body text not null,
  seal text not null,
  prev text not null,
  hash text not null,
  primary key (record, n)
);

create table if not exists whosaidgo.sentences (
  record text not null,
  id text not null,
  n int not null,
  words text not null,
  answers text,                     -- the question it answers
  taken_back_by text,
  primary key (record, id),
  foreign key (record, n) references whosaidgo.entries on delete cascade
);

create table if not exists whosaidgo.decisions (
  record text not null,
  id text not null,
  n int not null,
  agent text not null,
  act text not null,
  what text not null,
  whom text,
  amount numeric,
  verdict text not null check (verdict in ('go', 'ask', 'no')),
  rule text not null,
  sentence_id text,
  state text not null,
  primary key (record, id),
  unique (record, id, verdict),
  foreign key (record, n) references whosaidgo.entries on delete cascade,
  foreign key (record, sentence_id) references whosaidgo.sentences on delete cascade,
  constraint a_go_needs_a_sentence check (verdict <> 'go' or sentence_id is not null)
);

-- What an action rests on: the notice names the hall, so it rests on the hall payment.
create table if not exists whosaidgo.rests_on (
  record text not null,
  decision_id text not null,
  on_id text not null,
  primary key (record, decision_id, on_id),
  foreign key (record, decision_id) references whosaidgo.decisions on delete cascade,
  foreign key (record, on_id) references whosaidgo.decisions on delete cascade
);

-- A receipt can only belong to a go.
create table if not exists whosaidgo.receipts (
  record text not null,
  decision_id text not null,
  verdict text not null default 'go' check (verdict = 'go'),
  n int not null,
  paid numeric,
  file text not null,               -- the file is a Meko artifact
  sha256 text not null,
  primary key (record, decision_id),
  foreign key (record, n) references whosaidgo.entries on delete cascade,
  foreign key (record, decision_id, verdict) references whosaidgo.decisions (record, id, verdict) on delete cascade
);
