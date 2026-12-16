-- Eenmalig uitvoeren in Supabase → SQL Editor.
-- Nodig voor man/vrouw en het uitvinken van kantoorpersoneel
-- op de pagina Medische keuringen (jaaropgave Travel Clinic).

ALTER TABLE crew
ADD COLUMN IF NOT EXISTS geslacht TEXT;

ALTER TABLE crew
ADD COLUMN IF NOT EXISTS is_kantoor BOOLEAN DEFAULT false;

COMMENT ON COLUMN crew.geslacht IS 'man of vrouw, voor de jaaropgave varende werknemers';
COMMENT ON COLUMN crew.is_kantoor IS 'Kantoorpersoneel: telt niet mee als varende werknemer';
