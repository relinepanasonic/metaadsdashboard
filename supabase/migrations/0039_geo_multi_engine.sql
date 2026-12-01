-- ============================================================================
-- 0039_geo_multi_engine.sql
-- Stores per-engine citation results (Claude, ChatGPT, Gemini, Qwen, DeepSeek)
-- on each geo_prompts row.
-- ============================================================================

alter table public.geo_prompts
  add column if not exists engine_results jsonb not null default '{}'::jsonb;
