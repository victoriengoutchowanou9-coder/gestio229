-- ==============================================================================
-- GESTIO 229 — MIGRATION M093 : AGRO-BUSINESS ÉTAPE 5
-- Alimentation/Formulation, Transformation, Matériel/Équipements, RH Terrain
-- et Liaisons Financières Multi-Ateliers Anti-Double Enregistrement
-- ==============================================================================
-- Silo strict : public.agro_* avec (company_id, sector_slug = 'agrobusiness')
-- Aucun impact sur les 19 autres secteurs.
-- ==============================================================================

BEGIN;

-- ─── 1. FORMULES DE RATIONS & ALIMENTS ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.agro_aliments_formules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    code TEXT NOT NULL,
    nom TEXT NOT NULL,
    espece_cible TEXT NOT NULL,
    phase_cible TEXT NOT NULL DEFAULT 'CROISSANCE',
    unite_sortie TEXT NOT NULL DEFAULT 'kg',
    rendement_kg_batch NUMERIC(14,3) NOT NULL DEFAULT 100,
    ingredients_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    notes_nutritionniste TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_by TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_agro_formules_company ON public.agro_aliments_formules(company_id, sector_slug);

-- ─── 2. FABRICATION INTERNE D'ALIMENTS ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.agro_aliments_fabrications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    reference TEXT NOT NULL,
    exploitation_id UUID NOT NULL REFERENCES public.agro_exploitations(id) ON DELETE CASCADE,
    atelier_id UUID REFERENCES public.agro_ateliers(id) ON DELETE SET NULL,
    formule_id UUID REFERENCES public.agro_aliments_formules(id) ON DELETE SET NULL,
    date_fabrication DATE NOT NULL DEFAULT CURRENT_DATE,
    quantite_prevue_kg NUMERIC(14,3) NOT NULL DEFAULT 0,
    quantite_fabriquee_kg NUMERIC(14,3) NOT NULL DEFAULT 0,
    cout_matieres_premieres NUMERIC(14,2) NOT NULL DEFAULT 0,
    frais_broyage_melange_energie NUMERIC(14,2) NOT NULL DEFAULT 0,
    cout_total_revient NUMERIC(14,2) NOT NULL DEFAULT 0,
    cout_unitaire_kg NUMERIC(14,4) NOT NULL DEFAULT 0,
    intrant_lot_produit_id UUID REFERENCES public.agro_intrants_lots(id) ON DELETE SET NULL,
    composants_consommes_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    statut TEXT NOT NULL DEFAULT 'VALIDE',
    responsable_nom TEXT,
    observations TEXT,
    created_by TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_agro_fab_company ON public.agro_aliments_fabrications(company_id, date_fabrication DESC);

-- ─── 3. TRANSFORMATION AGROALIMENTAIRE ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.agro_transformations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    reference TEXT NOT NULL,
    exploitation_id UUID NOT NULL REFERENCES public.agro_exploitations(id) ON DELETE CASCADE,
    atelier_id UUID REFERENCES public.agro_ateliers(id) ON DELETE SET NULL,
    date_transformation DATE NOT NULL DEFAULT CURRENT_DATE,
    produit_source_type TEXT NOT NULL DEFAULT 'STOCK_PRODUCTION',
    stock_production_source_id UUID REFERENCES public.agro_stock_production(id) ON DELETE SET NULL,
    lot_source_id UUID REFERENCES public.agro_lots(id) ON DELETE SET NULL,
    produit_source_nom TEXT NOT NULL,
    quantite_entree NUMERIC(14,3) NOT NULL DEFAULT 0,
    unite_entree TEXT NOT NULL DEFAULT 'kg',
    produit_fini_nom TEXT NOT NULL,
    categorie_fini TEXT NOT NULL DEFAULT 'TRANSFORME',
    quantite_sortie NUMERIC(14,3) NOT NULL DEFAULT 0,
    unite_sortie TEXT NOT NULL DEFAULT 'kg',
    quantite_pertes NUMERIC(14,3) NOT NULL DEFAULT 0,
    taux_rendement_pct NUMERIC(6,2) NOT NULL DEFAULT 0,
    frais_transformation NUMERIC(14,2) NOT NULL DEFAULT 0,
    cout_matiere_source NUMERIC(14,2) NOT NULL DEFAULT 0,
    cout_total_revient NUMERIC(14,2) NOT NULL DEFAULT 0,
    cout_unitaire_fini NUMERIC(14,4) NOT NULL DEFAULT 0,
    stock_production_fini_id UUID REFERENCES public.agro_stock_production(id) ON DELETE SET NULL,
    libere_vente_directe BOOLEAN NOT NULL DEFAULT false,
    responsable_nom TEXT,
    statut TEXT NOT NULL DEFAULT 'VALIDE',
    notes TEXT,
    created_by TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_agro_transfo_company ON public.agro_transformations(company_id, date_transformation DESC);

-- ─── 4. MATÉRIEL, ENGINS & ÉQUIPEMENTS ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.agro_materiels (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    code TEXT NOT NULL,
    nom TEXT NOT NULL,
    categorie TEXT NOT NULL DEFAULT 'AUTRE',
    exploitation_id UUID NOT NULL REFERENCES public.agro_exploitations(id) ON DELETE CASCADE,
    atelier_id UUID REFERENCES public.agro_ateliers(id) ON DELETE SET NULL,
    installation_id UUID REFERENCES public.agro_installations(id) ON DELETE SET NULL,
    date_acquisition DATE,
    valeur_acquisition NUMERIC(14,2) NOT NULL DEFAULT 0,
    numero_serie TEXT,
    compteur_unite TEXT NOT NULL DEFAULT 'heures',
    compteur_actuel NUMERIC(14,2) NOT NULL DEFAULT 0,
    etat TEXT NOT NULL DEFAULT 'FONCTIONNEL',
    prochaine_maintenance_date DATE,
    responsable_nom TEXT,
    notes TEXT,
    created_by TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_agro_materiels_company ON public.agro_materiels(company_id, exploitation_id);

CREATE TABLE IF NOT EXISTS public.agro_materiels_journaux (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    materiel_id UUID NOT NULL REFERENCES public.agro_materiels(id) ON DELETE CASCADE,
    exploitation_id UUID NOT NULL REFERENCES public.agro_exploitations(id) ON DELETE CASCADE,
    atelier_id UUID REFERENCES public.agro_ateliers(id) ON DELETE SET NULL,
    type_evenement TEXT NOT NULL DEFAULT 'UTILISATION',
    date_evenement DATE NOT NULL DEFAULT CURRENT_DATE,
    compteur_releve NUMERIC(14,2) NOT NULL DEFAULT 0,
    quantite_carburant_l NUMERIC(14,3) NOT NULL DEFAULT 0,
    cout_carburant NUMERIC(14,2) NOT NULL DEFAULT 0,
    cout_maintenance NUMERIC(14,2) NOT NULL DEFAULT 0,
    description TEXT,
    intervenant_nom TEXT,
    depense_id TEXT,
    est_imputee_atelier BOOLEAN NOT NULL DEFAULT true,
    statut TEXT NOT NULL DEFAULT 'VALIDE',
    created_by TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_agro_mat_jrn_company ON public.agro_materiels_journaux(company_id, materiel_id, date_evenement DESC);

-- ─── 5. MAIN-D'ŒUVRE TERRAIN & POINTAGES ──────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.agro_travailleurs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    code TEXT NOT NULL,
    nom_complet TEXT NOT NULL,
    telephone TEXT,
    type_contrat TEXT NOT NULL DEFAULT 'JOURNALIER',
    specialite TEXT,
    exploitation_id UUID REFERENCES public.agro_exploitations(id) ON DELETE SET NULL,
    atelier_defaut_id UUID REFERENCES public.agro_ateliers(id) ON DELETE SET NULL,
    taux_journalier NUMERIC(14,2) NOT NULL DEFAULT 0,
    taux_horaire NUMERIC(14,2) NOT NULL DEFAULT 0,
    mode_remuneration TEXT NOT NULL DEFAULT 'JOUR',
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_agro_travailleurs_company ON public.agro_travailleurs(company_id, is_active);

CREATE TABLE IF NOT EXISTS public.agro_pointages_main_oeuvre (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    travailleur_id UUID NOT NULL REFERENCES public.agro_travailleurs(id) ON DELETE CASCADE,
    travailleur_nom TEXT NOT NULL,
    exploitation_id UUID NOT NULL REFERENCES public.agro_exploitations(id) ON DELETE CASCADE,
    atelier_id UUID REFERENCES public.agro_ateliers(id) ON DELETE SET NULL,
    installation_id UUID REFERENCES public.agro_installations(id) ON DELETE SET NULL,
    lot_id UUID REFERENCES public.agro_lots(id) ON DELETE SET NULL,
    date_pointage DATE NOT NULL DEFAULT CURRENT_DATE,
    tache_realisee TEXT NOT NULL,
    jours_travailles NUMERIC(6,2) NOT NULL DEFAULT 1,
    heures_travaillees NUMERIC(8,2) NOT NULL DEFAULT 0,
    quantite_tache NUMERIC(14,2) NOT NULL DEFAULT 0,
    unite_tache TEXT,
    montant_calcule NUMERIC(14,2) NOT NULL DEFAULT 0,
    mode_paiement TEXT NOT NULL DEFAULT 'espece',
    statut_paiement TEXT NOT NULL DEFAULT 'A_PAYER',
    caisse_mouvement_id TEXT,
    depense_id TEXT,
    valide_par TEXT,
    observations TEXT,
    created_by TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_agro_pointages_company ON public.agro_pointages_main_oeuvre(company_id, date_pointage DESC, atelier_id);

-- ─── 6. REGISTRE ANALYTIQUE ANTI-DOUBLE COMPTABILISATION ───────────────────────
CREATE TABLE IF NOT EXISTS public.agro_imputations_financieres (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    reference TEXT NOT NULL,
    exploitation_id UUID NOT NULL REFERENCES public.agro_exploitations(id) ON DELETE CASCADE,
    atelier_id UUID REFERENCES public.agro_ateliers(id) ON DELETE SET NULL,
    installation_id UUID REFERENCES public.agro_installations(id) ON DELETE SET NULL,
    lot_id UUID REFERENCES public.agro_lots(id) ON DELETE SET NULL,
    date_operation DATE NOT NULL DEFAULT CURRENT_DATE,
    sens TEXT NOT NULL CHECK (sens IN ('CHARGE', 'RECETTE')),
    categorie_analytique TEXT NOT NULL,
    source_module TEXT NOT NULL,
    source_id TEXT NOT NULL,
    common_record_id TEXT,
    libelle TEXT NOT NULL,
    montant NUMERIC(14,2) NOT NULL DEFAULT 0,
    quantite NUMERIC(14,3) NOT NULL DEFAULT 0,
    unite TEXT,
    est_double_comptabilise_exclu BOOLEAN NOT NULL DEFAULT false,
    motif_exclusion TEXT,
    cree_par_nom TEXT,
    statut TEXT NOT NULL DEFAULT 'VALIDE',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_agro_imputations_company ON public.agro_imputations_financieres(company_id, atelier_id, date_operation DESC);

-- ─── 7. ISOLATION RLS MULTI-TENANT ───────────────────────────────────────────
DO $$
DECLARE
    tbl TEXT;
    pol RECORD;
BEGIN
    FOR tbl IN SELECT unnest(ARRAY[
        'agro_aliments_formules',
        'agro_aliments_fabrications',
        'agro_transformations',
        'agro_materiels',
        'agro_materiels_journaux',
        'agro_travailleurs',
        'agro_pointages_main_oeuvre',
        'agro_imputations_financieres'
    ])
    LOOP
        FOR pol IN
            SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = tbl
        LOOP
            EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, tbl);
        END LOOP;

        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
        EXECUTE format(
            'CREATE POLICY %I ON public.%I FOR ALL TO anon, authenticated USING (public.is_valid_tenant_company(company_id)) WITH CHECK (public.is_valid_tenant_company(company_id))',
            tbl || '_tenant_rls_policy',
            tbl
        );
    END LOOP;
END $$;

-- Synchronisation catalogue secteur agrobusiness
UPDATE public.sectors
SET specific_modules = '["agro_exploitations","agro_calendrier","agro_agriculture","agro_aviculture","agro_pisciculture","agro_elevages","agro_operations","agro_liaisons"]'::jsonb
WHERE slug = 'agrobusiness';

NOTIFY pgrst, 'reload schema';

COMMIT;
