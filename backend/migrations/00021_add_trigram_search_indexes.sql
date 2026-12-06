-- ==============================================================================
-- Migration: 00021_add_trigram_search_indexes.sql
-- Description: Adds pg_trgm GIN indexes on public.profiles (current_city, caste)
-- to eliminate sequential scans in search_profiles_paginated ILIKE filters and
-- COUNT(*) queries measured during the 100k-active-profile benchmark, plus a
-- matching DESC/DESC keyset pagination index on (created_at DESC, id DESC).
-- Task: T-048 (Measured PostgreSQL 100k Benchmark Tuning)
-- ==============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;

CREATE INDEX IF NOT EXISTS idx_profiles_current_city_trgm
    ON public.profiles USING gin (current_city public.gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_profiles_caste_trgm
    ON public.profiles USING gin (caste public.gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_profiles_keyset_desc
    ON public.profiles (created_at DESC, id DESC);

COMMIT;
