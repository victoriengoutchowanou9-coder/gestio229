-- =============================================================================
-- GESTIO 229 SaaS — MIGRATION M090 : AGRO-BUSINESS & ÉLEVAGE (ÉTAPE 2)
-- Modèle de données commun : Exploitations, Ateliers, Installations, Lots,
-- Unités configurables, Mouvements & Traçabilité, Transferts, Calendrier & Tâches
-- =============================================================================
-- RÈGLES STRICTES :
-- 1. Isolation multi-entreprise & multi-secteur : company_id + sector_slug='agrobusiness'
-- 2. Compatible Supabase Auth ET utilisateurs internes par PIN (is_valid_tenant_company)
-- 3. N'altère aucune table ou donnée des autres secteurs.
-- 4. Aucune suppression destructive des données existantes.
-- =============================================================================

BEGIN;

-- S'assurer que la fonction de validation multi-tenant existe (idempotent avec M076)
CREATE OR REPLACE FUNCTION public.is_valid_tenant_company(p_company_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_company_id IS NOT NULL
     AND EXISTS (
       SELECT 1
       FROM public.companies c
       WHERE c.id = p_company_id
         AND COALESCE(c.is_active, true) = true
     );
$$;

GRANT EXECUTE ON FUNCTION public.is_valid_tenant_company(UUID) TO anon, authenticated, service_role;

-- =============================================================================
-- 1. EXPLOITATIONS AGRICOLES & D'ÉLEVAGE (par entreprise et par site)
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.agro_exploitations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    site_id TEXT,
    site_nom TEXT,
    code VARCHAR(60) NOT NULL,
    nom VARCHAR(200) NOT NULL,
    localisation TEXT,
    ville VARCHAR(120),
    responsable_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
    responsable_nom VARCHAR(160),
    telephone VARCHAR(60),
    email VARCHAR(160),
    superficie NUMERIC(14,2) DEFAULT 0,
    superficie_unite VARCHAR(40) DEFAULT 'hectare',
    date_demarrage DATE DEFAULT CURRENT_DATE,
    statut VARCHAR(30) NOT NULL DEFAULT 'ACTIVE'
        CHECK (statut IN ('ACTIVE', 'EN_PREPARATION', 'SUSPENDUE', 'ARCHIVEE')),
    description TEXT,
    created_by UUID,
    created_by_nom VARCHAR(160),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agro_exploitations_comp
    ON public.agro_exploitations(company_id, sector_slug, statut);

-- =============================================================================
-- 2. ATELIERS DE PRODUCTION (activables/désactivables sans perte d'historique)
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.agro_ateliers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    exploitation_id UUID NOT NULL REFERENCES public.agro_exploitations(id) ON DELETE CASCADE,
    code VARCHAR(60) NOT NULL,
    nom VARCHAR(200) NOT NULL,
    type_atelier VARCHAR(40) NOT NULL
        CHECK (type_atelier IN (
            'CULTURES', 'POULETS_CHAIR', 'PONDEUSES', 'PISCICULTURE',
            'PORCINS', 'BOVINS', 'OVINS_CAPRINS', 'LAPINS',
            'CANARDS_DINDONS', 'TRANSFORMATION', 'AUTRE_ESPECE'
        )),
    espece_ou_filiere VARCHAR(120),
    responsable_id UUID,
    responsable_nom VARCHAR(160),
    date_ouverture DATE DEFAULT CURRENT_DATE,
    is_active BOOLEAN NOT NULL DEFAULT true,
    statut VARCHAR(30) NOT NULL DEFAULT 'ACTIF'
        CHECK (statut IN ('ACTIF', 'INACTIF', 'PAUSE', 'ARCHIVE')),
    config_metier JSONB DEFAULT '{}'::jsonb,
    description TEXT,
    created_by UUID,
    created_by_nom VARCHAR(160),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agro_ateliers_exp
    ON public.agro_ateliers(company_id, exploitation_id, is_active);

-- =============================================================================
-- 3. INSTALLATIONS (bâtiments, poulaillers, porcheries, magasins, étangs, bassins, parcelles...)
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.agro_installations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    exploitation_id UUID NOT NULL REFERENCES public.agro_exploitations(id) ON DELETE CASCADE,
    atelier_id UUID REFERENCES public.agro_ateliers(id) ON DELETE SET NULL,
    code VARCHAR(60) NOT NULL,
    nom VARCHAR(200) NOT NULL,
    type_installation VARCHAR(40) NOT NULL
        CHECK (type_installation IN (
            'PARCELLE', 'SERRE', 'POULAILLER', 'PORCHERIE', 'BATIMENT_ELEVAGE',
            'ETABLE', 'CLAPIER', 'BASSIN', 'ETANG', 'MAGASIN',
            'CHAMBRE_FROIDE', 'ZONE_STOCKAGE', 'UNITE_TRANSFORMATION', 'AUTRE'
        )),
    responsable_id UUID,
    responsable_nom VARCHAR(160),
    capacite NUMERIC(14,2) DEFAULT 0,
    capacite_unite VARCHAR(50) DEFAULT 'tête',
    superficie_ou_volume NUMERIC(14,2) DEFAULT 0,
    superficie_volume_unite VARCHAR(40) DEFAULT 'm²',
    etat VARCHAR(30) NOT NULL DEFAULT 'OPERATIONNEL'
        CHECK (etat IN ('OPERATIONNEL', 'EN_PREPARATION', 'VIDE_SANITAIRE', 'EN_MAINTENANCE', 'HORS_SERVICE', 'ARCHIVE')),
    localisation_gps VARCHAR(120),
    equipements JSONB DEFAULT '[]'::jsonb,
    metadata_specifique JSONB DEFAULT '{}'::jsonb,
    notes TEXT,
    created_by UUID,
    created_by_nom VARCHAR(160),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agro_installations_exp
    ON public.agro_installations(company_id, exploitation_id, type_installation);

-- =============================================================================
-- 4. HISTORIQUE D'ENTRETIEN DES INSTALLATIONS
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.agro_installations_entretiens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    exploitation_id UUID REFERENCES public.agro_exploitations(id) ON DELETE CASCADE,
    installation_id UUID NOT NULL REFERENCES public.agro_installations(id) ON DELETE CASCADE,
    type_intervention VARCHAR(40) NOT NULL
        CHECK (type_intervention IN (
            'NETTOYAGE', 'DESINFECTION', 'VIDE_SANITAIRE',
            'MAINTENANCE_PREVENTIVE', 'REPARATION', 'CONTROLE_EQUIPEMENT',
            'AMENDEMENT_SOL', 'AUTRE'
        )),
    date_intervention DATE NOT NULL DEFAULT CURRENT_DATE,
    description TEXT NOT NULL,
    cout NUMERIC(14,2) DEFAULT 0,
    intervenant_nom VARCHAR(160) NOT NULL,
    valide_par VARCHAR(160),
    statut VARCHAR(30) NOT NULL DEFAULT 'TERMINE'
        CHECK (statut IN ('PLANIFIE', 'EN_COURS', 'TERMINE', 'VALIDE')),
    prochaine_echeance DATE,
    created_by UUID,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agro_entretiens_inst
    ON public.agro_installations_entretiens(company_id, installation_id, date_intervention DESC);

-- =============================================================================
-- 5. UNITÉS CONFIGURABLES PAR ENTREPRISE
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.agro_unites (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    code VARCHAR(40) NOT NULL,
    libelle VARCHAR(100) NOT NULL,
    symbole VARCHAR(30) NOT NULL,
    categorie VARCHAR(40) NOT NULL
        CHECK (categorie IN (
            'POIDS', 'VOLUME', 'QUANTITE_ANIMALE', 'CONDITIONNEMENT',
            'SURFACE', 'TEMPS_TRAVAIL', 'INFRASTRUCTURE', 'AUTRE'
        )),
    unite_base VARCHAR(40),
    facteur_vers_base NUMERIC(16,6) DEFAULT 1,
    is_system BOOLEAN DEFAULT false,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agro_unites_comp
    ON public.agro_unites(company_id, sector_slug, is_active);

-- =============================================================================
-- 6. SOCLE COMMUN DES LOTS / BANDES / CAMPAGNES / CYCLES
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.agro_lots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    exploitation_id UUID NOT NULL REFERENCES public.agro_exploitations(id) ON DELETE CASCADE,
    atelier_id UUID NOT NULL REFERENCES public.agro_ateliers(id) ON DELETE CASCADE,
    installation_id UUID REFERENCES public.agro_installations(id) ON DELETE SET NULL,
    code_lot VARCHAR(80) NOT NULL,
    libelle VARCHAR(200) NOT NULL,
    type_cycle VARCHAR(40) NOT NULL
        CHECK (type_cycle IN (
            'CAMPAGNE_CULTURE', 'BANDE_CHAIR', 'LOT_PONDEUSES',
            'CYCLE_PISCICOLE', 'LOT_PORCIN', 'TROUPEAU_AUTRE', 'LOT_TRANSFORMATION'
        )),
    espece_ou_culture VARCHAR(120) NOT NULL,
    variete_ou_souche VARCHAR(120),
    date_debut DATE NOT NULL DEFAULT CURRENT_DATE,
    date_fin_prevue DATE,
    date_fin_reelle DATE,
    quantite_initiale NUMERIC(14,3) DEFAULT 0,
    quantite_actuelle NUMERIC(14,3) DEFAULT 0,
    unite VARCHAR(40) NOT NULL DEFAULT 'tête',
    responsable_id UUID,
    responsable_nom VARCHAR(160),
    statut VARCHAR(30) NOT NULL DEFAULT 'ACTIF'
        CHECK (statut IN ('PLANIFIE', 'ACTIF', 'EN_PRODUCTION', 'CLOTURE', 'ARCHIVE')),
    metadata JSONB DEFAULT '{}'::jsonb,
    created_by UUID,
    created_by_nom VARCHAR(160),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agro_lots_comp
    ON public.agro_lots(company_id, exploitation_id, atelier_id, statut);

-- =============================================================================
-- 7. MOUVEMENTS & TRAÇABILITÉ UNIFIÉE (jamais de suppression, contre-opération)
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.agro_mouvements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    exploitation_id UUID NOT NULL REFERENCES public.agro_exploitations(id) ON DELETE CASCADE,
    atelier_id UUID REFERENCES public.agro_ateliers(id) ON DELETE SET NULL,
    installation_id UUID REFERENCES public.agro_installations(id) ON DELETE SET NULL,
    lot_id UUID REFERENCES public.agro_lots(id) ON DELETE SET NULL,
    reference VARCHAR(100) NOT NULL,
    registre VARCHAR(40) NOT NULL
        CHECK (registre IN ('VIVANT', 'PRODUCTION', 'COMMERCIALISABLE', 'INTRANT_ALIMENT', 'TRANSFERT', 'AUTRE')),
    type_mouvement VARCHAR(60) NOT NULL,
    sens VARCHAR(30) NOT NULL
        CHECK (sens IN ('ENTREE', 'SORTIE', 'TRANSFERT', 'AJUSTEMENT', 'CONTRE_OPERATION')),
    designation VARCHAR(255) NOT NULL,
    quantite NUMERIC(14,3) NOT NULL,
    unite VARCHAR(40) NOT NULL,
    cout_unitaire NUMERIC(14,2) DEFAULT 0,
    valeur_totale NUMERIC(15,2) DEFAULT 0,
    date_operation TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    motif TEXT,
    piece_justificative TEXT,
    responsable_nom VARCHAR(160) NOT NULL,
    created_by UUID,
    created_by_nom VARCHAR(160) NOT NULL,
    statut_validation VARCHAR(30) NOT NULL DEFAULT 'VALIDE'
        CHECK (statut_validation IN ('BROUILLON', 'EN_ATTENTE', 'VALIDE', 'REJETE', 'ANNULE')),
    valide_par UUID,
    valide_par_nom VARCHAR(160),
    valide_at TIMESTAMPTZ,
    annule_mouvement_id UUID REFERENCES public.agro_mouvements(id) ON DELETE SET NULL,
    metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agro_mouvements_comp
    ON public.agro_mouvements(company_id, exploitation_id, date_operation DESC);

-- =============================================================================
-- 8. TRANSFERTS INTER-SITES / EXPLOITATIONS / ATELIERS (avec validation)
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.agro_transferts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    numero_document VARCHAR(100) NOT NULL,
    date_transfert TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    categorie_transfert VARCHAR(40) NOT NULL
        CHECK (categorie_transfert IN ('ANIMAUX', 'INTRANTS_ALIMENTS', 'PRODUCTION_RECOLTE', 'MATERIEL', 'AUTRE')),
    origine_exploitation_id UUID REFERENCES public.agro_exploitations(id) ON DELETE SET NULL,
    origine_atelier_id UUID REFERENCES public.agro_ateliers(id) ON DELETE SET NULL,
    origine_installation_id UUID REFERENCES public.agro_installations(id) ON DELETE SET NULL,
    origine_label VARCHAR(255) NOT NULL,
    destination_exploitation_id UUID REFERENCES public.agro_exploitations(id) ON DELETE SET NULL,
    destination_atelier_id UUID REFERENCES public.agro_ateliers(id) ON DELETE SET NULL,
    destination_installation_id UUID REFERENCES public.agro_installations(id) ON DELETE SET NULL,
    destination_label VARCHAR(255) NOT NULL,
    lot_id UUID REFERENCES public.agro_lots(id) ON DELETE SET NULL,
    designation VARCHAR(255) NOT NULL,
    quantite NUMERIC(14,3) NOT NULL CHECK (quantite > 0),
    unite VARCHAR(40) NOT NULL,
    valeur_estimee NUMERIC(15,2) DEFAULT 0,
    motif TEXT NOT NULL,
    statut VARCHAR(30) NOT NULL DEFAULT 'EN_ATTENTE'
        CHECK (statut IN ('BROUILLON', 'EN_ATTENTE', 'VALIDE', 'REJETE', 'ANNULE')),
    responsable_expedition VARCHAR(160) NOT NULL,
    responsable_reception VARCHAR(160),
    created_by UUID,
    created_by_nom VARCHAR(160) NOT NULL,
    valide_par UUID,
    valide_par_nom VARCHAR(160),
    valide_at TIMESTAMPTZ,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agro_transferts_comp
    ON public.agro_transferts(company_id, statut, date_transfert DESC);

-- =============================================================================
-- 9. CALENDRIER CENTRAL & TÂCHES OPÉRATIONNELLES
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.agro_taches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    exploitation_id UUID NOT NULL REFERENCES public.agro_exploitations(id) ON DELETE CASCADE,
    atelier_id UUID REFERENCES public.agro_ateliers(id) ON DELETE SET NULL,
    installation_id UUID REFERENCES public.agro_installations(id) ON DELETE SET NULL,
    lot_id UUID REFERENCES public.agro_lots(id) ON DELETE SET NULL,
    reference VARCHAR(80) NOT NULL,
    titre VARCHAR(255) NOT NULL,
    type_operation VARCHAR(40) NOT NULL
        CHECK (type_operation IN (
            'SEMIS', 'TRAITEMENT', 'VACCINATION', 'PESEE',
            'DISTRIBUTION_ALIMENT', 'NETTOYAGE', 'VIDE_SANITAIRE',
            'RECOLTE', 'MISE_BAS', 'CONTROLE_EAU', 'MAINTENANCE',
            'LIVRAISON', 'OBSERVATION', 'AUTRE'
        )),
    date_echeance DATE NOT NULL,
    heure_echeance VARCHAR(10),
    priorite VARCHAR(20) NOT NULL DEFAULT 'NORMALE'
        CHECK (priorite IN ('BASSE', 'NORMALE', 'HAUTE', 'URGENTE')),
    consignes TEXT,
    assigne_a_id UUID,
    assigne_a_nom VARCHAR(160) NOT NULL,
    responsable_validation_nom VARCHAR(160),
    statut VARCHAR(30) NOT NULL DEFAULT 'A_FAIRE'
        CHECK (statut IN ('A_FAIRE', 'EN_COURS', 'EN_ATTENTE_VALIDATION', 'TERMINEE', 'ANNULEE')),
    preuve_commentaire TEXT,
    preuve_photo_url TEXT,
    date_execution TIMESTAMPTZ,
    valide_par_id UUID,
    valide_par_nom VARCHAR(160),
    valide_at TIMESTAMPTZ,
    recurrence VARCHAR(20) DEFAULT 'AUCUNE'
        CHECK (recurrence IN ('AUCUNE', 'QUOTIDIENNE', 'HEBDOMADAIRE', 'MENSUELLE')),
    created_by UUID,
    created_by_nom VARCHAR(160),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agro_taches_comp
    ON public.agro_taches(company_id, exploitation_id, date_echeance, statut);

-- =============================================================================
-- 10. POLITIQUES RLS MULTI-TENANT (COMPATIBLE AUTH + UTILISATEURS PIN)
-- =============================================================================
DO $$
DECLARE
    tbl TEXT;
    pol RECORD;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'agro_exploitations',
        'agro_ateliers',
        'agro_installations',
        'agro_installations_entretiens',
        'agro_unites',
        'agro_lots',
        'agro_mouvements',
        'agro_transferts',
        'agro_taches'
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

-- =============================================================================
-- 11. SYNCHRONISATION CATALOGUE SECTEUR `agrobusiness` DANS public.sectors
-- =============================================================================
UPDATE public.sectors
SET specific_modules = '["agro_exploitations","agro_calendrier"]'::jsonb
WHERE slug = 'agrobusiness';

NOTIFY pgrst, 'reload schema';

COMMIT;
