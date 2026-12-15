CREATE TABLE public.github_activity_cache (
  login text PRIMARY KEY,
  days jsonb NOT NULL DEFAULT '[]'::jsonb,
  total integer NOT NULL DEFAULT 0,
  fetched_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.github_activity_cache TO service_role;
ALTER TABLE public.github_activity_cache ENABLE ROW LEVEL SECURITY;