-- =============================================================================
-- GESTIO 229 SaaS — MIGRATION M091 : AGRO-BUSINESS & ÉLEVAGE (ÉTAPE 3)
-- Stock à 3 registres strictement séparés + Aliments/Intrants + Inventaires :
--   1. Stock vivant / cheptel (mouvements typés, jamais vendable d'office)
--   2. Stock de production (récoltes, œufs, pêches, tri & conditionnement)
--   3. Stock commercialisable (quantités explicitement libérées & réservations)
--   4. Aliments & intrants (lots, péremptions, sorties atelier sans double charge)
--   5. Inventaires périodiques (théorique vs physique, écarts justifiés)
-- =============================================================================

BEGIN;

-- =============================================================================
-- 1. MOUVEMENTS DU STOCK VIVANT / CHEPTEL
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.agro_stock_vivant_mouvements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    exploitation_id UUID NOT NULL REFERENCES public.agro_exploitations(id) ON DELETE CASCADE,
    atelier_id UUID NOT NULL REFERENCES public.agro_ateliers(id) ON DELETE CASCADE,
    installation_id UUID REFERENCES public.agro_installations(id) ON DELETE SET NULL,
    lot_id UUID NOT NULL REFERENCES public.agro_lots(id) ON DELETE CASCADE,
    reference VARCHAR(100) NOT NULL,
    type_mouvement VARCHAR(40) NOT NULL
        CHECK (type_mouvement IN (
            'ENTREE_INITIALE', 'ENTREE_COMPLEMENTAIRE', 'NAISSANCE',
            'MORTALITE', 'REFORME', 'DISPARITION',
            'TRANSFERT_ENTRANT', 'TRANSFERT_SORTANT',
            'VENTE_VIVANT', 'ABATTAGE', 'AJUSTEMENT_INVENTAIRE', 'CONTRE_OPERATION'
        )),
    sens VARCHAR(10) NOT NULL CHECK (sens IN ('PLUS', 'MOINS')),
    quantite NUMERIC(14,3) NOT NULL CHECK (quantite >= 0),
    unite VARCHAR(30) NOT NULL DEFAULT 'tête',
    poids_total_kg NUMERIC(14,3) DEFAULT 0,
    cout_unitaire NUMERIC(14,2) DEFAULT 0,
    date_mouvement TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    motif TEXT,
    piece_justificative TEXT,
    responsable_nom VARCHAR(160) NOT NULL,
    created_by UUID,
    created_by_nom VARCHAR(160) NOT NULL,
    statut_validation VARCHAR(30) NOT NULL DEFAULT 'VALIDE'
        CHECK (statut_validation IN ('EN_ATTENTE', 'VALIDE', 'REJETE', 'ANNULE')),
    valide_par_nom VARCHAR(160),
    valide_at TIMESTAMPTZ,
    annule_mouvement_id UUID REFERENCES public.agro_stock_vivant_mouvements(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agro_vivant_lot
    ON public.agro_stock_vivant_mouvements(company_id, lot_id, date_mouvement DESC);

-- =============================================================================
-- 2. STOCK DE PRODUCTION (récoltes, œufs collectés, poissons pêchés, lait...)
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.agro_stock_production (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    exploitation_id UUID NOT NULL REFERENCES public.agro_exploitations(id) ON DELETE CASCADE,
    atelier_id UUID NOT NULL REFERENCES public.agro_ateliers(id) ON DELETE CASCADE,
    installation_id UUID REFERENCES public.agro_installations(id) ON DELETE SET NULL,
    lot_id UUID REFERENCES public.agro_lots(id) ON DELETE SET NULL,
    reference VARCHAR(100) NOT NULL,
    categorie_production VARCHAR(40) NOT NULL
        CHECK (categorie_production IN (
            'OEUFS', 'POISSON_PECHE', 'RECOLTE_AGRICOLE',
            'LAIT', 'CARCASSE_ABATTUE', 'PRODUIT_TRANSFORME', 'AUTRE'
        )),
    designation VARCHAR(200) NOT NULL,
    etat_produit VARCHAR(30) NOT NULL DEFAULT 'BRUT'
        CHECK (etat_produit IN (
            'BRUT', 'FRAIS', 'SECHE', 'TRIE', 'CALIBRE', 'TRANSFORME', 'CONDITIONNE', 'PRET_VENTE'
        )),
    calibre_ou_qualite VARCHAR(80),
    taux_humidite_pct NUMERIC(5,2),
    date_collecte DATE NOT NULL DEFAULT CURRENT_DATE,
    unite VARCHAR(40) NOT NULL DEFAULT 'kg',
    quantite_brute NUMERIC(14,3) NOT NULL DEFAULT 0,
    quantite_commercialisable_triee NUMERIC(14,3) NOT NULL DEFAULT 0,
    quantite_cassee_ou_declassee NUMERIC(14,3) NOT NULL DEFAULT 0,
    quantite_autoconsommee NUMERIC(14,3) NOT NULL DEFAULT 0,
    quantite_transformee NUMERIC(14,3) NOT NULL DEFAULT 0,
    quantite_perdue NUMERIC(14,3) NOT NULL DEFAULT 0,
    quantite_deja_liberee NUMERIC(14,3) NOT NULL DEFAULT 0,
    cout_revient_unitaire NUMERIC(14,2) DEFAULT 0,
    responsable_nom VARCHAR(160) NOT NULL,
    notes TEXT,
    statut VARCHAR(30) NOT NULL DEFAULT 'EN_STOCK'
        CHECK (statut IN ('EN_STOCK', 'PARTIELLEMENT_LIBERE', 'TOTALEMENT_LIBERE', 'EPUISE', 'ARCHIVE')),
    created_by UUID,
    created_by_nom VARCHAR(160),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agro_production_comp
    ON public.agro_stock_production(company_id, exploitation_id, atelier_id, date_collecte DESC);

-- =============================================================================
-- 3. STOCK COMMERCIALISABLE (UNIQUEMENT QUANTITÉS EXPLICITEMENT LIBÉRÉES)
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.agro_stock_commercialisable (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    exploitation_id UUID NOT NULL REFERENCES public.agro_exploitations(id) ON DELETE CASCADE,
    atelier_id UUID NOT NULL REFERENCES public.agro_ateliers(id) ON DELETE CASCADE,
    installation_id UUID REFERENCES public.agro_installations(id) ON DELETE SET NULL,
    lot_id UUID REFERENCES public.agro_lots(id) ON DELETE SET NULL,
    production_id UUID REFERENCES public.agro_stock_production(id) ON DELETE SET NULL,
    product_id UUID,
    reference VARCHAR(100) NOT NULL,
    source_type VARCHAR(30) NOT NULL CHECK (source_type IN ('CHEPTEL_VIVANT', 'PRODUCTION', 'TRANSFORMATION')),
    designation VARCHAR(220) NOT NULL,
    categorie VARCHAR(80),
    unite VARCHAR(40) NOT NULL DEFAULT 'tête',
    poids_moyen_kg NUMERIC(10,3),
    quantite_liberee NUMERIC(14,3) NOT NULL CHECK (quantite_liberee >= 0),
    quantite_reservee NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK (quantite_reservee >= 0),
    quantite_vendue NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK (quantite_vendue >= 0),
    quantite_perdue_retour NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK (quantite_perdue_retour >= 0),
    prix_unitaire_conseille NUMERIC(14,2) DEFAULT 0,
    cout_revient_unitaire NUMERIC(14,2) DEFAULT 0,
    delai_attente_jusqu_au DATE,
    date_liberation TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    libere_par_id UUID,
    libere_par_nom VARCHAR(160) NOT NULL,
    notes TEXT,
    statut VARCHAR(30) NOT NULL DEFAULT 'DISPONIBLE'
        CHECK (statut IN ('DISPONIBLE', 'EPUISE', 'BLOQUE_SANITAIRE', 'ARCHIVE')),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agro_comm_comp
    ON public.agro_stock_commercialisable(company_id, atelier_id, statut);

-- =============================================================================
-- 4. RÉSERVATIONS ACTIVES SUR STOCK COMMERCIALISABLE
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.agro_reservations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    commercialisable_id UUID NOT NULL REFERENCES public.agro_stock_commercialisable(id) ON DELETE CASCADE,
    reference VARCHAR(100) NOT NULL,
    client_id UUID,
    client_nom VARCHAR(200) NOT NULL,
    client_tel VARCHAR(60),
    quantite NUMERIC(14,3) NOT NULL CHECK (quantite > 0),
    unite VARCHAR(40) NOT NULL,
    prix_unitaire NUMERIC(14,2) DEFAULT 0,
    date_reservation TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    date_livraison_prevue DATE,
    statut VARCHAR(30) NOT NULL DEFAULT 'ACTIVE'
        CHECK (statut IN ('ACTIVE', 'CONVERTIE_VENTE', 'ANNULEE', 'EXPIREE')),
    notes TEXT,
    cree_par_id UUID,
    cree_par_nom VARCHAR(160) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agro_reservations_comm
    ON public.agro_reservations(company_id, commercialisable_id, statut);

-- =============================================================================
-- 5. ALIMENTS, INTRANTS, SEMENCES & PRODUITS VÉTÉRINAIRES (MAGASIN CENTRAL)
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.agro_intrants_lots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    exploitation_id UUID NOT NULL REFERENCES public.agro_exploitations(id) ON DELETE CASCADE,
    installation_id UUID REFERENCES public.agro_installations(id) ON DELETE SET NULL,
    product_id UUID,
    code_article VARCHAR(80) NOT NULL,
    designation VARCHAR(220) NOT NULL,
    categorie VARCHAR(40) NOT NULL
        CHECK (categorie IN (
            'ALIMENT_PROVENDE', 'MATIERE_PREMIERE', 'SEMENCE_PLANT',
            'ENGRAIS_AMENDEMENT', 'PHYTOSANITAIRE', 'VETERINAIRE',
            'EMBALLAGE', 'CONSOMMABLE'
        )),
    numero_lot VARCHAR(100) NOT NULL,
    fournisseur_id UUID,
    fournisseur_nom VARCHAR(200),
    unite VARCHAR(40) NOT NULL DEFAULT 'sac',
    quantite_initiale NUMERIC(14,3) NOT NULL DEFAULT 0,
    quantite_disponible NUMERIC(14,3) NOT NULL DEFAULT 0,
    seuil_alerte NUMERIC(14,3) NOT NULL DEFAULT 5,
    cout_unitaire NUMERIC(14,2) NOT NULL DEFAULT 0,
    date_achat DATE DEFAULT CURRENT_DATE,
    date_peremption DATE,
    delai_securite_jours INTEGER DEFAULT 0,
    statut VARCHAR(30) NOT NULL DEFAULT 'DISPONIBLE'
        CHECK (statut IN ('DISPONIBLE', 'STOCK_BAS', 'EPUISE', 'EXPIRE', 'BLOQUE')),
    notes TEXT,
    created_by UUID,
    created_by_nom VARCHAR(160),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agro_intrants_comp
    ON public.agro_intrants_lots(company_id, exploitation_id, categorie, statut);

-- =============================================================================
-- 6. MOUVEMENTS D'INTRANTS & SORTIES VERS ATELIERS (ANTI-DOUBLE CHARGE)
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.agro_intrants_mouvements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    exploitation_id UUID NOT NULL REFERENCES public.agro_exploitations(id) ON DELETE CASCADE,
    intrant_lot_id UUID NOT NULL REFERENCES public.agro_intrants_lots(id) ON DELETE CASCADE,
    atelier_destination_id UUID REFERENCES public.agro_ateliers(id) ON DELETE SET NULL,
    lot_destination_id UUID REFERENCES public.agro_lots(id) ON DELETE SET NULL,
    installation_destination_id UUID REFERENCES public.agro_installations(id) ON DELETE SET NULL,
    reference VARCHAR(100) NOT NULL,
    type_mouvement VARCHAR(40) NOT NULL
        CHECK (type_mouvement IN (
            'ENTREE_ACHAT', 'SORTIE_ATELIER', 'RETOUR_MAGASIN',
            'PERTE_PEREMPTION', 'TRANSFERT', 'AJUSTEMENT_INVENTAIRE', 'CONTRE_OPERATION'
        )),
    sens VARCHAR(10) NOT NULL CHECK (sens IN ('ENTREE', 'SORTIE')),
    quantite NUMERIC(14,3) NOT NULL CHECK (quantite >= 0),
    unite VARCHAR(40) NOT NULL,
    cout_unitaire NUMERIC(14,2) NOT NULL DEFAULT 0,
    valeur_totale NUMERIC(15,2) NOT NULL DEFAULT 0,
    est_valorise_achat BOOLEAN NOT NULL DEFAULT true,
    autorisation_exceptionnelle BOOLEAN NOT NULL DEFAULT false,
    autorise_par_nom VARCHAR(160),
    motif TEXT,
    date_mouvement TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    responsable_nom VARCHAR(160) NOT NULL,
    created_by UUID,
    created_by_nom VARCHAR(160) NOT NULL,
    statut_validation VARCHAR(30) NOT NULL DEFAULT 'VALIDE'
        CHECK (statut_validation IN ('VALIDE', 'ANNULE')),
    annule_mouvement_id UUID REFERENCES public.agro_intrants_mouvements(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agro_intrants_mvt_lot
    ON public.agro_intrants_mouvements(company_id, intrant_lot_id, date_mouvement DESC);

-- =============================================================================
-- 7. INVENTAIRES PHYSIQUES PÉRIODIQUES & ÉCARTS
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.agro_inventaires (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    sector_slug TEXT NOT NULL DEFAULT 'agrobusiness',
    exploitation_id UUID NOT NULL REFERENCES public.agro_exploitations(id) ON DELETE CASCADE,
    atelier_id UUID REFERENCES public.agro_ateliers(id) ON DELETE SET NULL,
    installation_id UUID REFERENCES public.agro_installations(id) ON DELETE SET NULL,
    lot_id UUID REFERENCES public.agro_lots(id) ON DELETE SET NULL,
    intrant_lot_id UUID REFERENCES public.agro_intrants_lots(id) ON DELETE SET NULL,
    reference VARCHAR(100) NOT NULL,
    registre VARCHAR(40) NOT NULL
        CHECK (registre IN ('VIVANT', 'PRODUCTION', 'COMMERCIALISABLE', 'INTRANT_ALIMENT')),
    designation VARCHAR(220) NOT NULL,
    unite VARCHAR(40) NOT NULL,
    stock_theorique NUMERIC(14,3) NOT NULL,
    stock_physique NUMERIC(14,3) NOT NULL,
    ecart NUMERIC(14,3) NOT NULL,
    valeur_unitaire NUMERIC(14,2) DEFAULT 0,
    valeur_ecart NUMERIC(15,2) DEFAULT 0,
    motif_ecart TEXT,
    piece_justificative TEXT,
    date_inventaire DATE NOT NULL DEFAULT CURRENT_DATE,
    responsable_nom VARCHAR(160) NOT NULL,
    statut VARCHAR(30) NOT NULL DEFAULT 'VALIDE'
        CHECK (statut IN ('EN_COURS', 'VALIDE', 'REJETE')),
    valide_par_nom VARCHAR(160),
    created_by UUID,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agro_inventaires_comp
    ON public.agro_inventaires(company_id, exploitation_id, registre, date_inventaire DESC);

-- =============================================================================
-- 8. RLS MULTI-TENANT STRICT (AUTH + UTILISATEURS PIN)
-- =============================================================================
DO $$
DECLARE
    tbl TEXT;
    pol RECORD;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'agro_stock_vivant_mouvements',
        'agro_stock_production',
        'agro_stock_commercialisable',
        'agro_reservations',
        'agro_intrants_lots',
        'agro_intrants_mouvements',
        'agro_inventaires'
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

NOTIFY pgrst, 'reload schema';

COMMIT;
