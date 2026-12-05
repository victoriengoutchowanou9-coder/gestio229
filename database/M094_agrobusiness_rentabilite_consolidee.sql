-- ==============================================================================
-- GESTIO 229 — MIGRATION M094 : AGRO-BUSINESS ÉTAPE 6
-- Rentabilité détaillée par atelier/lot/campagne & consolidation multi-ateliers
-- ==============================================================================
-- Silo strict : public.agro_rentabilite_clotures avec (company_id, sector_slug = 'agrobusiness')
-- Aucun impact sur les 19 autres secteurs.
-- ==============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.agro_rentabilite_clotures (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    reference TEXT NOT NULL,
    exploitation_id UUID REFERENCES public.agro_exploitations(id) ON DELETE SET NULL,
    exploitation_nom TEXT,
    periode_debut DATE NOT NULL,
    periode_fin DATE NOT NULL,
    mode_repartition_communs TEXT NOT NULL DEFAULT 'PRORATA_CHARGES',
    total_recettes NUMERIC(14,2) NOT NULL DEFAULT 0,
    total_charges_directes NUMERIC(14,2) NOT NULL DEFAULT 0,
    total_charges_communes NUMERIC(14,2) NOT NULL DEFAULT 0,
    total_charges_nettes NUMERIC(14,2) NOT NULL DEFAULT 0,
    resultat_net_consolide NUMERIC(14,2) NOT NULL DEFAULT 0,
    taux_marge_pct NUMERIC(8,2) NOT NULL DEFAULT 0,
    valeur_stock_restant_indicative NUMERIC(14,2) NOT NULL DEFAULT 0,
    nb_ecritures_exclues_antidoublon INTEGER NOT NULL DEFAULT 0,
    details_ateliers_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    details_lots_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    notes TEXT,
    cloture_par_nom TEXT,
    created_by TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_agro_rentabilite_company ON public.agro_rentabilite_clotures(company_id, created_at DESC);

ALTER TABLE public.agro_rentabilite_clotures ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS agro_rentabilite_clotures_tenant_rls_policy ON public.agro_rentabilite_clotures;
CREATE POLICY agro_rentabilite_clotures_tenant_rls_policy
    ON public.agro_rentabilite_clotures
    FOR ALL
    TO anon, authenticated
    USING (public.is_valid_tenant_company(company_id))
    WITH CHECK (public.is_valid_tenant_company(company_id));

-- Synchronisation catalogue secteur agrobusiness
UPDATE public.sectors
SET specific_modules = '["agro_exploitations","agro_calendrier","agro_agriculture","agro_aviculture","agro_pisciculture","agro_elevages","agro_operations","agro_liaisons","agro_rentabilite"]'::jsonb
WHERE slug = 'agrobusiness';

NOTIFY pgrst, 'reload schema';

COMMIT;
