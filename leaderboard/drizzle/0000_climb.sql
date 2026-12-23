CREATE TABLE race_scores (
  id TEXT PRIMARY KEY,
  race TEXT NOT NULL,
  car TEXT NOT NULL,
  elapsed INTEGER NOT NULL CHECK(elapsed BETWEEN 1 AND 240000),
  posted INTEGER NOT NULL,
  driver TEXT NOT NULL,
  owner TEXT NOT NULL,
  digest TEXT NOT NULL UNIQUE,
  shared INTEGER NOT NULL CHECK(shared IN (0,1)),
  UNIQUE (race, car, owner)
);
--> statement-breakpoint
CREATE INDEX race_fastest ON race_scores (race, elapsed, posted, id);
--> statement-breakpoint
CREATE INDEX car_fastest ON race_scores (race, car, elapsed, posted, id);
--> statement-breakpoint
CREATE INDEX race_expiry ON race_scores (posted);
--> statement-breakpoint
CREATE TABLE race_ghosts (
  id TEXT PRIMARY KEY REFERENCES race_scores(id) ON DELETE CASCADE,
  replay BLOB NOT NULL CHECK(length(replay) <= 160000)
);
--> statement-breakpoint
CREATE TABLE race_writes (
  bucket INTEGER NOT NULL,
  owner TEXT NOT NULL,
  attempts INTEGER NOT NULL,
  PRIMARY KEY (bucket, owner)
);
