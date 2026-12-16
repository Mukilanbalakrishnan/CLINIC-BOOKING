-- Store structured clinical prescription template JSON on consultation_sessions
ALTER TABLE consultation_sessions
    ADD COLUMN IF NOT EXISTS prescription JSONB;
