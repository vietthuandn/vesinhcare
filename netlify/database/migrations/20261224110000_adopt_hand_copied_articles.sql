-- Some of the new articles were copied by hand from the preview of PR 11 into the live admin before that PR was merged.
-- The hand-made copy is the one to keep. The insert before this skips a copy with the same slug; a copy with the same
-- title (ignoring case and spaces, draft or published) under another slug is handled here: the inserted article goes and its address leads to the copy.
WITH doubled AS (
  SELECT DISTINCT ON (new.id) new.id, new.slug, copy.slug AS kept
  FROM entries new JOIN entries copy ON copy.type = 'post' AND LOWER(REGEXP_REPLACE(TRIM(copy.title), '\s+', ' ', 'g')) = LOWER(REGEXP_REPLACE(TRIM(new.title), '\s+', ' ', 'g'))
    AND copy.id < new.id
  WHERE new.type = 'post' AND new.slug IN (
    'cac-cong-ty-ve-sinh-cong-nghiep-uy-tin-o-sai-gon',
    've-sinh-cong-nghiep-sai-gon-truoc-tet-2027',
    'hop-dong-ve-sinh-cong-nghiep-dieu-khoan-va-nghiem-thu',
    'danh-bong-san-da-marble-granite-tai-tp-ho-chi-minh',
    've-sinh-truong-hoc-tai-tp-ho-chi-minh'
  )
  ORDER BY new.id, copy.id
), removed AS (
  DELETE FROM entries WHERE id IN (SELECT id FROM doubled)
)
INSERT INTO redirects (from_path, to_path)
SELECT '/tin-tuc/' || slug, '/tin-tuc/' || kept FROM doubled
ON CONFLICT (from_path) DO NOTHING;

-- Text pasted from the preview keeps the preview's address in its pictures and links. The same files are on this site.
UPDATE entries SET
  body = REPLACE(body, 'https://deploy-preview-11--vesinhcare.netlify.app/', '/'),
  cover = REPLACE(cover, 'https://deploy-preview-11--vesinhcare.netlify.app/', '/')
WHERE body LIKE '%https://deploy-preview-11--vesinhcare.netlify.app/%' OR cover LIKE 'https://deploy-preview-11--vesinhcare.netlify.app/%';
