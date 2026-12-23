-- Everything the leaderboard knows. A player is a secret that stays in the browser; only its fingerprint is kept here.
CREATE TABLE players (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  -- The name without capitals, spaces and signs, so nobody can look like somebody else.
  plain TEXT NOT NULL UNIQUE,
  barred INTEGER NOT NULL DEFAULT 0,
  made INTEGER NOT NULL
);

-- The best run of a player per board. A board is a car and a route, like 'drover:ridge-run'.
CREATE TABLE runs (
  board TEXT NOT NULL,
  player TEXT NOT NULL,
  time REAL NOT NULL,
  paint INTEGER NOT NULL,
  made INTEGER NOT NULL,
  -- A few places along the way, to recognise a copy of somebody else's run.
  trace TEXT NOT NULL,
  PRIMARY KEY (board, player)
) WITHOUT ROWID;
CREATE INDEX runs_in_order ON runs (board, time, made);
CREATE INDEX runs_of_player ON runs (player);

-- The recordings of the fastest ones. Kept apart, because they are a thousand times as big as the rest.
CREATE TABLE ghosts (
  board TEXT NOT NULL,
  player TEXT NOT NULL,
  data TEXT NOT NULL,
  PRIMARY KEY (board, player)
);
