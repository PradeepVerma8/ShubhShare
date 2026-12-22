#!/bin/sh
set -eu
psql -v ON_ERROR_STOP=1 -U postgres -d postgres <<'SQL'
\getenv password APP_DB_PASSWORD
CREATE ROLE share LOGIN PASSWORD :'password';
CREATE DATABASE share OWNER share;
REVOKE ALL ON DATABASE share FROM PUBLIC;
SQL
