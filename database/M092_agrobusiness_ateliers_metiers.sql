-- =============================================================================
-- GESTIO 229 SaaS — MIGRATION M092 : AGRO-BUSINESS & ÉLEVAGE (ÉTAPE 4)
-- Modules métier détaillés :
--   1. Agriculture (campagnes, rotation, interventions, observations, récoltes)
--   2. Aviculture (poulets de chair, pondeuses, suivi quotidien, pesées, œufs)
--   3. Pisciculture (cycles, mesures d'eau, échantillonnages, pêches)
--   4. Porcins (identification/généalogie, reproductions, maternité, sevrage)
--   5. Registre sanitaire configurable & Autres espèces extensibles
-- =============================================================================

BEGIN;

-- =============================================================================
-- 1. AGRICULTURE : CAMPAGNES, INTERVENTIONS, OBSERVATIONS & RÉCOLTES
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.agro_campagnes_cultures (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    exploitation_id UUID NOT NULL REFERENCES public.agro_exploitations(id) ON DELETE CASCADE,
    atelier_id UUID NOT NULL REFERENCES public.agro_ateliers(id) ON DELETE CASCADE,
    installation_id UUID NOT NULL REFERENCES public.agro_installations(id) ON DELETE CASCADE,
    lot_id UUID REFERENCES public.agro_lots(id) ON DELETE SET NULL,
    code_campagne VARCHAR(80) NOT NULL,
    culture VARCHAR(120) NOT NULL,
    famille_botanique VARCHAR(100),
    variete VARCHAR(120),
    superficie_ha NUMERIC(12,4) NOT NULL DEFAULT 1,
    date_preparation DATE,
    date_semis DATE NOT NULL DEFAULT CURRENT_DATE,
    cycle_prevu_jours INTEGER DEFAULT 90,
    date_recolte_prevue DATE,
    objectif_rendement_kg_ha NUMERIC(14,2) DEFAULT 0,
    responsable_nom VARCHAR(160) NOT NULL,
    statut VARCHAR(30) NOT NULL DEFAULT 'EN_COURS'
        CHECK (statut IN ('PLANIFIEE', 'PREPARATION', 'EN_COURS', 'EN_RECOLTE', 'CLOTUREE', 'ANNULEE')),
    notes TEXT,
    created_by UUID,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agro_campagnes_comp
    ON public.agro_campagnes_cultures(company_id, installation_id, date_semis DESC);

CREATE TABLE IF NOT EXISTS public.agro_interventions_culturales (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    exploitation_id UUID NOT NULL REFERENCES public.agro_exploitations(id) ON DELETE CASCADE,
    campagne_id UUID NOT NULL REFERENCES public.agro_campagnes_cultures(id) ON DELETE CASCADE,
    installation_id UUID NOT NULL REFERENCES public.agro_installations(id) ON DELETE CASCADE,
    type_intervention VARCHAR(40) NOT NULL
        CHECK (type_intervention IN (
            'DEFRICHAGE', 'LABOUR', 'BILLONNAGE', 'SEMIS_REPIQUAGE',
            'IRRIGATION', 'DESHERBAGE', 'FERTILISATION', 'TRAITEMENT_PHYTO',
            'MAIN_OEUVRE', 'AUTRE'
        )),
    date_intervention DATE NOT NULL DEFAULT CURRENT_DATE,
    intrant_lot_id UUID REFERENCES public.agro_intrants_lots(id) ON DELETE SET NULL,
    intrant_nom VARCHAR(200),
    dose_prevue NUMERIC(14,3) DEFAULT 0,
    quantite_reelle NUMERIC(14,3) DEFAULT 0,
    unite VARCHAR(40) DEFAULT 'kg',
    delai_securite_jours INTEGER DEFAULT 0,
    main_oeuvre_jours NUMERIC(10,2) DEFAULT 0,
    cout_main_oeuvre NUMERIC(14,2) DEFAULT 0,
    cout_intrant_estime NUMERIC(14,2) DEFAULT 0,
    intervenant_nom VARCHAR(160) NOT NULL,
    valide_par_pro VARCHAR(160),
    notes TEXT,
    created_by UUID,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agro_interv_camp
    ON public.agro_interventions_culturales(company_id, campagne_id, date_intervention DESC);

CREATE TABLE IF NOT EXISTS public.agro_observations_culturales (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    campagne_id UUID NOT NULL REFERENCES public.agro_campagnes_cultures(id) ON DELETE CASCADE,
    date_observation DATE NOT NULL DEFAULT CURRENT_DATE,
    stade_ou_theme VARCHAR(40) NOT NULL
        CHECK (stade_ou_theme IN ('LEVEE', 'CROISSANCE', 'MALADIE', 'RAVAGEUR', 'STRESS_HYDRIQUE', 'DEGAT_CLIMATIQUE', 'AUTRE')),
    severite VARCHAR(20) NOT NULL DEFAULT 'INFO'
        CHECK (severite IN ('INFO', 'ATTENTION', 'CRITIQUE')),
    description TEXT NOT NULL,
    recommandation_pro TEXT,
    photo_url TEXT,
    observateur_nom VARCHAR(160) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.agro_recoltes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    exploitation_id UUID NOT NULL REFERENCES public.agro_exploitations(id) ON DELETE CASCADE,
    atelier_id UUID NOT NULL REFERENCES public.agro_ateliers(id) ON DELETE CASCADE,
    campagne_id UUID NOT NULL REFERENCES public.agro_campagnes_cultures(id) ON DELETE CASCADE,
    installation_id UUID NOT NULL REFERENCES public.agro_installations(id) ON DELETE CASCADE,
    production_stock_id UUID REFERENCES public.agro_stock_production(id) ON DELETE SET NULL,
    date_recolte DATE NOT NULL DEFAULT CURRENT_DATE,
    equipe_nom VARCHAR(160) NOT NULL,
    unite VARCHAR(40) NOT NULL DEFAULT 'kg',
    quantite_brute NUMERIC(14,3) NOT NULL DEFAULT 0,
    quantite_commercialisable NUMERIC(14,3) NOT NULL DEFAULT 0,
    quantite_pertes NUMERIC(14,3) NOT NULL DEFAULT 0,
    qualite VARCHAR(60) DEFAULT 'Standard',
    taux_humidite_pct NUMERIC(5,2),
    etat_post_recolte VARCHAR(30) NOT NULL DEFAULT 'FRAIS'
        CHECK (etat_post_recolte IN ('FRAIS', 'SECHE', 'TRIE', 'TRANSFORME', 'PRET_VENTE')),
    lieu_stockage VARCHAR(160),
    cout_recolte NUMERIC(14,2) DEFAULT 0,
    notes TEXT,
    created_by UUID,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =============================================================================
-- 2. AVICULTURE : POULETS DE CHAIR & POULES PONDEUSES
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.agro_aviculture_bandes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    exploitation_id UUID NOT NULL REFERENCES public.agro_exploitations(id) ON DELETE CASCADE,
    atelier_id UUID NOT NULL REFERENCES public.agro_ateliers(id) ON DELETE CASCADE,
    installation_id UUID REFERENCES public.agro_installations(id) ON DELETE SET NULL,
    lot_id UUID REFERENCES public.agro_lots(id) ON DELETE SET NULL,
    type_aviculture VARCHAR(20) NOT NULL CHECK (type_aviculture IN ('CHAIR', 'PONDEUSES')),
    code_bande VARCHAR(80) NOT NULL,
    nom_bande VARCHAR(200) NOT NULL,
    souche VARCHAR(120) NOT NULL,
    fournisseur_couvoir VARCHAR(160),
    document_provenance_ref VARCHAR(160),
    date_arrivee DATE NOT NULL DEFAULT CURRENT_DATE,
    age_initial_jours INTEGER DEFAULT 1,
    effectif_initial INTEGER NOT NULL CHECK (effectif_initial > 0),
    prix_unitaire_sujet NUMERIC(14,2) DEFAULT 0,
    cout_transport NUMERIC(14,2) DEFAULT 0,
    autres_charges_mise_en_place NUMERIC(14,2) DEFAULT 0,
    objectif_duree_jours INTEGER DEFAULT 45,
    objectif_poids_final_g NUMERIC(10,2) DEFAULT 2000,
    objectif_taux_ponte_pct NUMERIC(5,2) DEFAULT 80,
    seuil_alerte_mortalite_jour_pct NUMERIC(5,2) DEFAULT 1.5,
    phase_actuelle VARCHAR(30) DEFAULT 'DEMARRAGE',
    responsable_nom VARCHAR(160) NOT NULL,
    statut VARCHAR(30) NOT NULL DEFAULT 'ACTIVE'
        CHECK (statut IN ('ACTIVE', 'EN_PONTE', 'PRETE_VENTE', 'CLOTUREE', 'ARCHIVE')),
    notes TEXT,
    created_by UUID,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.agro_aviculture_suivi_quotidien (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    bande_id UUID NOT NULL REFERENCES public.agro_aviculture_bandes(id) ON DELETE CASCADE,
    date_suivi DATE NOT NULL DEFAULT CURRENT_DATE,
    effectif_observe INTEGER NOT NULL DEFAULT 0,
    mortalites INTEGER NOT NULL DEFAULT 0,
    reformes INTEGER NOT NULL DEFAULT 0,
    disparitions INTEGER NOT NULL DEFAULT 0,
    phase_aliment VARCHAR(30) DEFAULT 'DEMARRAGE',
    aliment_reference VARCHAR(160),
    aliment_lot VARCHAR(100),
    aliment_distribue_kg NUMERIC(12,3) NOT NULL DEFAULT 0,
    eau_consommee_litres NUMERIC(12,2) DEFAULT 0,
    temperature_saisie_c NUMERIC(5,2),
    alerte_variation BOOLEAN DEFAULT false,
    observations TEXT,
    agent_nom VARCHAR(160) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.agro_aviculture_pesees (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    bande_id UUID NOT NULL REFERENCES public.agro_aviculture_bandes(id) ON DELETE CASCADE,
    date_pesee DATE NOT NULL DEFAULT CURRENT_DATE,
    age_jours INTEGER DEFAULT 1,
    taille_echantillon INTEGER NOT NULL DEFAULT 10,
    poids_moyen_g NUMERIC(10,2) NOT NULL,
    poids_min_g NUMERIC(10,2),
    poids_max_g NUMERIC(10,2),
    homogeneite_pct NUMERIC(5,2),
    objectif_eleveur_g NUMERIC(10,2),
    responsable_nom VARCHAR(160) NOT NULL,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.agro_pondeuses_collectes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    exploitation_id UUID NOT NULL REFERENCES public.agro_exploitations(id) ON DELETE CASCADE,
    atelier_id UUID NOT NULL REFERENCES public.agro_ateliers(id) ON DELETE CASCADE,
    bande_id UUID NOT NULL REFERENCES public.agro_aviculture_bandes(id) ON DELETE CASCADE,
    production_stock_id UUID REFERENCES public.agro_stock_production(id) ON DELETE SET NULL,
    date_collecte DATE NOT NULL DEFAULT CURRENT_DATE,
    tournee VARCHAR(60) DEFAULT 'Matin',
    effectif_poules_presentes INTEGER NOT NULL DEFAULT 0,
    oeufs_total_collectes INTEGER NOT NULL DEFAULT 0,
    oeufs_commercialisables INTEGER NOT NULL DEFAULT 0,
    oeufs_casses INTEGER NOT NULL DEFAULT 0,
    oeufs_feles INTEGER NOT NULL DEFAULT 0,
    oeufs_sales INTEGER NOT NULL DEFAULT 0,
    oeufs_declasses INTEGER NOT NULL DEFAULT 0,
    oeufs_autoconsommes INTEGER NOT NULL DEFAULT 0,
    oeufs_transformes INTEGER NOT NULL DEFAULT 0,
    oeufs_perdus INTEGER NOT NULL DEFAULT 0,
    calibre VARCHAR(60) DEFAULT 'Moyen',
    nb_plateaux_30 NUMERIC(10,2) DEFAULT 0,
    taux_ponte_pct NUMERIC(6,2) DEFAULT 0,
    agent_nom VARCHAR(160) NOT NULL,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =============================================================================
-- 3. PISCICULTURE : CYCLES, EAU, ÉCHANTILLONNAGES & PÊCHES
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.agro_pisciculture_cycles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    exploitation_id UUID NOT NULL REFERENCES public.agro_exploitations(id) ON DELETE CASCADE,
    atelier_id UUID NOT NULL REFERENCES public.agro_ateliers(id) ON DELETE CASCADE,
    installation_id UUID NOT NULL REFERENCES public.agro_installations(id) ON DELETE CASCADE,
    lot_id UUID REFERENCES public.agro_lots(id) ON DELETE SET NULL,
    code_cycle VARCHAR(80) NOT NULL,
    espece VARCHAR(100) NOT NULL,
    origine_alevins VARCHAR(160),
    date_empoissonnement DATE NOT NULL DEFAULT CURRENT_DATE,
    quantite_alevins INTEGER NOT NULL CHECK (quantite_alevins > 0),
    poids_initial_moyen_g NUMERIC(10,2) DEFAULT 5,
    cout_alevins NUMERIC(14,2) DEFAULT 0,
    mortalites_cumulees INTEGER DEFAULT 0,
    retraits_echappees INTEGER DEFAULT 0,
    poids_moyen_actuel_g NUMERIC(10,2) DEFAULT 5,
    biomasse_estimee_kg NUMERIC(14,2) DEFAULT 0,
    aliment_cumule_kg NUMERIC(14,2) DEFAULT 0,
    cout_aliment_cumule NUMERIC(14,2) DEFAULT 0,
    seuil_temp_min NUMERIC(5,2) DEFAULT 24,
    seuil_temp_max NUMERIC(5,2) DEFAULT 32,
    seuil_ph_min NUMERIC(4,2) DEFAULT 6.5,
    seuil_ph_max NUMERIC(4,2) DEFAULT 8.5,
    seuil_oxygene_min NUMERIC(5,2) DEFAULT 4.0,
    responsable_nom VARCHAR(160) NOT NULL,
    statut VARCHAR(30) NOT NULL DEFAULT 'ACTIF'
        CHECK (statut IN ('ACTIF', 'EN_PECHE', 'CLOTURE', 'ARCHIVE')),
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.agro_pisciculture_eau (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    cycle_id UUID NOT NULL REFERENCES public.agro_pisciculture_cycles(id) ON DELETE CASCADE,
    installation_id UUID NOT NULL REFERENCES public.agro_installations(id) ON DELETE CASCADE,
    date_mesure TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    temperature_c NUMERIC(5,2),
    ph NUMERIC(4,2),
    oxygene_mg_l NUMERIC(5,2),
    transparence_cm NUMERIC(6,2),
    alerte_hors_seuil BOOLEAN DEFAULT false,
    action_corrective TEXT,
    agent_nom VARCHAR(160) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.agro_pisciculture_echantillonnages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    cycle_id UUID NOT NULL REFERENCES public.agro_pisciculture_cycles(id) ON DELETE CASCADE,
    date_echantillonnage DATE NOT NULL DEFAULT CURRENT_DATE,
    nb_poissons_peses INTEGER NOT NULL DEFAULT 20,
    poids_moyen_g NUMERIC(10,2) NOT NULL,
    biomasse_estimee_kg NUMERIC(14,2) NOT NULL DEFAULT 0,
    mortalites_periode INTEGER DEFAULT 0,
    echappees_periode INTEGER DEFAULT 0,
    aliment_periode_kg NUMERIC(12,2) DEFAULT 0,
    granulometrie VARCHAR(40),
    responsable_nom VARCHAR(160) NOT NULL,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.agro_pisciculture_peches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    exploitation_id UUID NOT NULL REFERENCES public.agro_exploitations(id) ON DELETE CASCADE,
    atelier_id UUID NOT NULL REFERENCES public.agro_ateliers(id) ON DELETE CASCADE,
    cycle_id UUID NOT NULL REFERENCES public.agro_pisciculture_cycles(id) ON DELETE CASCADE,
    production_stock_id UUID REFERENCES public.agro_stock_production(id) ON DELETE SET NULL,
    type_peche VARCHAR(20) NOT NULL CHECK (type_peche IN ('PARTIELLE', 'FINALE')),
    date_peche DATE NOT NULL DEFAULT CURRENT_DATE,
    quantite_tetes INTEGER,
    poids_total_peche_kg NUMERIC(14,3) NOT NULL,
    poids_vendable_kg NUMERIC(14,3) NOT NULL,
    pertes_kg NUMERIC(14,3) DEFAULT 0,
    poids_moyen_g NUMERIC(10,2),
    qualite VARCHAR(60) DEFAULT 'Frais',
    frais_peche_glace_transport NUMERIC(14,2) DEFAULT 0,
    responsable_nom VARCHAR(160) NOT NULL,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =============================================================================
-- 4. ÉLEVAGE PORCIN : ANIMAUX, GÉNÉALOGIE & REPRODUCTION / MATERNITÉ
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.agro_porcins_animaux (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    exploitation_id UUID NOT NULL REFERENCES public.agro_exploitations(id) ON DELETE CASCADE,
    atelier_id UUID NOT NULL REFERENCES public.agro_ateliers(id) ON DELETE CASCADE,
    installation_id UUID REFERENCES public.agro_installations(id) ON DELETE SET NULL,
    lot_id UUID REFERENCES public.agro_lots(id) ON DELETE SET NULL,
    identifiant_unique VARCHAR(80) NOT NULL,
    nom_ou_boucle VARCHAR(120),
    sexe VARCHAR(15) NOT NULL CHECK (sexe IN ('MALE', 'FEMELLE', 'INDETERMINE')),
    race VARCHAR(100),
    categorie VARCHAR(30) NOT NULL
        CHECK (categorie IN ('PORCELET', 'CROISSANCE', 'ENGRAISSEMENT', 'TRUIE', 'VERRAT', 'REPRODUCTEUR')),
    date_naissance_ou_entree DATE NOT NULL DEFAULT CURRENT_DATE,
    origine VARCHAR(160),
    mere_id UUID REFERENCES public.agro_porcins_animaux(id) ON DELETE SET NULL,
    mere_code VARCHAR(80),
    pere_id UUID REFERENCES public.agro_porcins_animaux(id) ON DELETE SET NULL,
    pere_code VARCHAR(80),
    poids_actuel_kg NUMERIC(10,2) DEFAULT 0,
    statut VARCHAR(30) NOT NULL DEFAULT 'ACTIF'
        CHECK (statut IN ('ACTIF', 'GESTATION', 'ALLAITEMENT', 'PRET_VENTE', 'VENDU', 'REFORME', 'DECEDE')),
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.agro_porcins_reproductions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    exploitation_id UUID NOT NULL REFERENCES public.agro_exploitations(id) ON DELETE CASCADE,
    atelier_id UUID NOT NULL REFERENCES public.agro_ateliers(id) ON DELETE CASCADE,
    truie_id UUID NOT NULL REFERENCES public.agro_porcins_animaux(id) ON DELETE CASCADE,
    truie_code VARCHAR(80) NOT NULL,
    verrat_id UUID REFERENCES public.agro_porcins_animaux(id) ON DELETE SET NULL,
    verrat_code VARCHAR(80),
    type_saillie VARCHAR(30) NOT NULL DEFAULT 'SAILLIE_NATURELLE'
        CHECK (type_saillie IN ('SAILLIE_NATURELLE', 'INSEMINATION')),
    date_chaleur DATE,
    date_saillie DATE NOT NULL DEFAULT CURRENT_DATE,
    date_mise_bas_prevue DATE,
    resultat_gestation VARCHAR(30) DEFAULT 'EN_ATTENTE'
        CHECK (resultat_gestation IN ('EN_ATTENTE', 'CONFIRMEE', 'ECHOUEE', 'MISE_BAS_EFFECTUEE')),
    date_mise_bas_reelle DATE,
    nes_vivants INTEGER DEFAULT 0,
    mort_nes INTEGER DEFAULT 0,
    pertes_maternite INTEGER DEFAULT 0,
    date_sevrage DATE,
    nb_sevres INTEGER DEFAULT 0,
    poids_moyen_sevrage_kg NUMERIC(8,2),
    lot_destination_id UUID REFERENCES public.agro_lots(id) ON DELETE SET NULL,
    intervenant_nom VARCHAR(160) NOT NULL,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- =============================================================================
-- 5. REGISTRE SANITAIRE & BIOSÉCURITÉ TRANS-ATELIERS
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.agro_sanitaire_evenements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    exploitation_id UUID NOT NULL REFERENCES public.agro_exploitations(id) ON DELETE CASCADE,
    atelier_id UUID REFERENCES public.agro_ateliers(id) ON DELETE SET NULL,
    installation_id UUID REFERENCES public.agro_installations(id) ON DELETE SET NULL,
    lot_id UUID REFERENCES public.agro_lots(id) ON DELETE SET NULL,
    cible_label VARCHAR(200) NOT NULL,
    type_evenement VARCHAR(40) NOT NULL
        CHECK (type_evenement IN ('VACCINATION', 'PROPHYLAXIE', 'TRAITEMENT_PRESCRIT', 'CONSULTATION_VET', 'OBSERVATION_SYMPTOME', 'BIOSECURITE')),
    date_evenement DATE NOT NULL DEFAULT CURRENT_DATE,
    symptomes_rapportes TEXT,
    produit_utilise VARCHAR(200),
    lot_produit VARCHAR(100),
    dose_prescrite VARCHAR(120),
    delai_attente_jours INTEGER DEFAULT 0,
    fin_delai_attente DATE,
    prescripteur_vet VARCHAR(160),
    intervenant_nom VARCHAR(160) NOT NULL,
    resultat_observe TEXT,
    document_ref VARCHAR(200),
    statut VARCHAR(30) NOT NULL DEFAULT 'REALISE'
        CHECK (statut IN ('PLANIFIE', 'REALISE', 'ANNULE')),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =============================================================================
-- 6. AUTRES ÉLEVAGES : ARCHITECTURE EXTENSIBLE CONFIGURABLE PAR ESPÈCE
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.agro_especes_configs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    code_espece VARCHAR(60) NOT NULL,
    nom_espece VARCHAR(120) NOT NULL,
    groupe_type VARCHAR(40) NOT NULL
        CHECK (groupe_type IN ('BOVINS', 'OVINS_CAPRINS', 'LAPINS', 'CANARDS_DINDONS', 'AUTRE')),
    unite_principale VARCHAR(40) DEFAULT 'tête',
    etapes_production JSONB DEFAULT '[]'::jsonb,
    champs_actifs JSONB DEFAULT '[]'::jsonb,
    indicateurs_actifs JSONB DEFAULT '[]'::jsonb,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.agro_autres_elevages_suivis (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    exploitation_id UUID NOT NULL REFERENCES public.agro_exploitations(id) ON DELETE CASCADE,
    atelier_id UUID NOT NULL REFERENCES public.agro_ateliers(id) ON DELETE CASCADE,
    espece_config_id UUID REFERENCES public.agro_especes_configs(id) ON DELETE SET NULL,
    lot_id UUID REFERENCES public.agro_lots(id) ON DELETE SET NULL,
    espece_nom VARCHAR(120) NOT NULL,
    date_evenement DATE NOT NULL DEFAULT CURRENT_DATE,
    type_evenement VARCHAR(60) NOT NULL,
    effectif_concerne NUMERIC(12,2) DEFAULT 0,
    poids_moyen_kg NUMERIC(10,2),
    production_lait_litres NUMERIC(12,2),
    production_oeufs_unites INTEGER,
    donnees_specifiques JSONB DEFAULT '{}'::jsonb,
    observations TEXT,
    responsable_nom VARCHAR(160) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =============================================================================
-- 7. POLITIQUES RLS MULTI-TENANT STRICTES
-- =============================================================================
DO $$
DECLARE
    tbl TEXT;
    pol RECORD;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'agro_campagnes_cultures',
        'agro_interventions_culturales',
        'agro_observations_culturales',
        'agro_recoltes',
        'agro_aviculture_bandes',
        'agro_aviculture_suivi_quotidien',
        'agro_aviculture_pesees',
        'agro_pondeuses_collectes',
        'agro_pisciculture_cycles',
        'agro_pisciculture_eau',
        'agro_pisciculture_echantillonnages',
        'agro_pisciculture_peches',
        'agro_porcins_animaux',
        'agro_porcins_reproductions',
        'agro_sanitaire_evenements',
        'agro_especes_configs',
        'agro_autres_elevages_suivis'
    ]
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
SET specific_modules = '["agro_exploitations","agro_calendrier","agro_agriculture","agro_aviculture","agro_pisciculture","agro_elevages"]'::jsonb
WHERE slug = 'agrobusiness';

NOTIFY pgrst, 'reload schema';

COMMIT;
