-- Uploaded pictures, kept here when the site uses its own database (DATABASE_URL) instead of Netlify's.
CREATE TABLE media_files (
  name TEXT PRIMARY KEY,
  data BYTEA NOT NULL
);
