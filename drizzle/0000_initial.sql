CREATE TABLE accounts (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  salt TEXT NOT NULL,
  password_hash TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  account_id TEXT,
  expires INTEGER NOT NULL,
  state TEXT
);
--> statement-breakpoint
CREATE TABLE workspaces (
  account_id TEXT PRIMARY KEY,
  state TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE auth_limits (
  key_hash TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
