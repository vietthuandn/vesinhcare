-- The same check as 20261224110000, but ignoring case and spaces in the title, and counting drafts too.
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
