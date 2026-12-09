-- =============================================================================
-- GESTIO 229 ERP — M095 : Isolation Stricte des Destinataires & Index Performance
-- =============================================================================
-- 1. Ajoute site_id, sector_id, sector_slug et is_active sur parametres_destinataires
-- 2. Rattache sans risque les anciens destinataires uniquement si l'entreprise
--    ne possède qu'un seul secteur certain (zéro rattachement arbitraire, zéro suppression)
-- 3. Isole email_delivery_logs par (company_id, site_id, sector_id, sector_slug)
-- 4. Crée la file fiable email_dispatch_queue pour les envois SMTP asynchrones
-- 5. Ajoute des index composites ciblés sur les tables volumineuses
-- =============================================================================

-- ─── 1. TABLE public.parametres_destinataires ────────────────────────────────
ALTER TABLE IF EXISTS public.parametres_destinataires
  ADD COLUMN IF NOT EXISTS site_id TEXT,
  ADD COLUMN IF NOT EXISTS sector_id TEXT,
  ADD COLUMN IF NOT EXISTS sector_slug VARCHAR(100),
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- Synchronisation transparente actif <-> is_active
UPDATE public.parametres_destinataires
SET is_active = COALESCE(actif, true)
WHERE is_active IS DISTINCT FROM COALESCE(actif, true);

CREATE OR REPLACE FUNCTION public.sync_parametres_destinataires_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.is_active IS NULL THEN
    NEW.is_active := COALESCE(NEW.actif, true);
  END IF;
  IF NEW.actif IS NULL OR (TG_OP = 'UPDATE' AND NEW.is_active IS DISTINCT FROM OLD.is_active) THEN
    NEW.actif := NEW.is_active;
  ELSIF TG_OP = 'UPDATE' AND NEW.actif IS DISTINCT FROM OLD.actif THEN
    NEW.is_active := NEW.actif;
  END IF;

  IF NEW.sector_slug IS NOT NULL THEN
    NEW.sector_slug := lower(trim(regexp_replace(NEW.sector_slug, '^sec-', '', 'i')));
  END IF;
  IF (NEW.sector_id IS NULL OR trim(NEW.sector_id) = '') AND NEW.sector_slug IS NOT NULL THEN
    NEW.sector_id := NEW.sector_slug;
  END IF;
  IF (NEW.sector_slug IS NULL OR trim(NEW.sector_slug) = '') AND NEW.sector_id IS NOT NULL THEN
    NEW.sector_slug := lower(trim(regexp_replace(NEW.sector_id, '^sec-', '', 'i')));
  END IF;

  NEW.email := lower(trim(NEW.email));
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_parametres_destinataires_fields ON public.parametres_destinataires;
CREATE TRIGGER trg_sync_parametres_destinataires_fields
  BEFORE INSERT OR UPDATE ON public.parametres_destinataires
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_parametres_destinataires_fields();

-- Rattachement sécurisé des anciens destinataires sans sector_id/sector_slug :
-- UNIQUEMENT pour les entreprises qui n'ont qu'un seul secteur identifié avec certitude.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'company_activities') THEN
    WITH single_sector_companies AS (
      SELECT
        ca.company_id,
        MIN(lower(trim(regexp_replace(ca.sector_slug, '^sec-', '', 'i')))) AS unique_sector_slug,
        MIN(ca.id::text) AS unique_sector_id,
        MIN(ca.settings->>'site_id') AS unique_site_id
      FROM public.company_activities ca
      WHERE COALESCE(ca.status, 'ACTIVE') <> 'ARCHIVEE'
      GROUP BY ca.company_id
      HAVING COUNT(DISTINCT lower(trim(regexp_replace(ca.sector_slug, '^sec-', '', 'i')))) = 1
    )
    UPDATE public.parametres_destinataires pd
    SET
      sector_slug = ssc.unique_sector_slug,
      sector_id = COALESCE(NULLIF(pd.sector_id, ''), ssc.unique_sector_slug),
      site_id = COALESCE(NULLIF(pd.site_id, ''), ssc.unique_site_id)
    FROM single_sector_companies ssc
    WHERE pd.company_id = ssc.company_id
      AND (pd.sector_id IS NULL OR trim(pd.sector_id) = '')
      AND (pd.sector_slug IS NULL OR trim(pd.sector_slug) = '');
  END IF;
END $$;

-- Index composite strict + unicité contextuelle (un même email peut exister dans 2 secteurs distincts)
CREATE INDEX IF NOT EXISTS idx_param_destinataires_scope
  ON public.parametres_destinataires(company_id, site_id, sector_id, sector_slug, is_active, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_param_destinataires_unique_ctx
  ON public.parametres_destinataires(
    company_id,
    COALESCE(site_id, ''),
    COALESCE(NULLIF(sector_slug, ''), NULLIF(sector_id, ''), ''),
    lower(email)
  );

-- Politiques RLS sécurisées sur parametres_destinataires
ALTER TABLE public.parametres_destinataires ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Lecture destinataires" ON public.parametres_destinataires;
DROP POLICY IF EXISTS "Modification destinataires" ON public.parametres_destinataires;
DROP POLICY IF EXISTS "parametres_destinataires_tenant_rls_policy" ON public.parametres_destinataires;

CREATE POLICY "parametres_destinataires_tenant_rls_policy"
  ON public.parametres_destinataires
  FOR ALL
  TO anon, authenticated
  USING (
    public.is_valid_tenant_company(company_id)
  )
  WITH CHECK (
    public.is_valid_tenant_company(company_id)
  );

-- ─── 2. TABLE public.email_delivery_logs (Isolation Historique) ───────────────
CREATE TABLE IF NOT EXISTS public.email_delivery_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID REFERENCES public.companies(id) ON DELETE CASCADE,
  site_id TEXT,
  sector_id TEXT,
  sector_slug VARCHAR(100),
  caisse_id TEXT,
  recipient_email TEXT NOT NULL,
  email_type TEXT NOT NULL DEFAULT 'cash_report',
  status TEXT NOT NULL DEFAULT 'demande',
  provider TEXT NOT NULL DEFAULT 'pending',
  subject TEXT,
  error_message TEXT,
  ip_address TEXT,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE IF EXISTS public.email_delivery_logs
  ADD COLUMN IF NOT EXISTS company_id UUID REFERENCES public.companies(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS site_id TEXT,
  ADD COLUMN IF NOT EXISTS sector_id TEXT,
  ADD COLUMN IF NOT EXISTS sector_slug VARCHAR(100),
  ADD COLUMN IF NOT EXISTS caisse_id TEXT;

-- Backfill sécurisé de company_id / sector_slug depuis metadata JSONB existant
UPDATE public.email_delivery_logs
SET
  company_id = COALESCE(
    company_id,
    CASE
      WHEN (metadata->>'companyId') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      THEN (metadata->>'companyId')::uuid
      ELSE NULL
    END
  ),
  site_id = COALESCE(site_id, NULLIF(metadata->>'siteId', '')),
  sector_id = COALESCE(sector_id, NULLIF(metadata->>'secteurId', ''), NULLIF(metadata->>'sectorId', '')),
  sector_slug = COALESCE(
    sector_slug,
    lower(trim(regexp_replace(COALESCE(NULLIF(metadata->>'sectorSlug', ''), NULLIF(metadata->>'secteurId', '')), '^sec-', '', 'i')))
  ),
  caisse_id = COALESCE(caisse_id, NULLIF(metadata->>'caisseId', ''))
WHERE metadata IS NOT NULL
  AND (company_id IS NULL OR sector_slug IS NULL OR sector_id IS NULL);

CREATE INDEX IF NOT EXISTS idx_email_delivery_logs_scope
  ON public.email_delivery_logs(company_id, site_id, sector_id, sector_slug, created_at DESC);

ALTER TABLE public.email_delivery_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "email_delivery_logs_tenant_rls_policy" ON public.email_delivery_logs;
CREATE POLICY "email_delivery_logs_tenant_rls_policy"
  ON public.email_delivery_logs
  FOR ALL
  TO anon, authenticated
  USING (
    company_id IS NULL OR public.is_valid_tenant_company(company_id)
  )
  WITH CHECK (
    company_id IS NULL OR public.is_valid_tenant_company(company_id)
  );

-- ─── 3. FILE D'ATTENTE FIABLE D'ENVOI SMTP ASYNCHRONE ────────────────────────
CREATE TABLE IF NOT EXISTS public.email_dispatch_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID REFERENCES public.companies(id) ON DELETE CASCADE,
  site_id TEXT,
  sector_id TEXT,
  sector_slug VARCHAR(100),
  caisse_id TEXT,
  cloture_id TEXT,
  recipients TEXT[] NOT NULL DEFAULT '{}'::text[],
  subject TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  last_error TEXT,
  next_retry_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_email_dispatch_queue_pending
  ON public.email_dispatch_queue(status, next_retry_at)
  WHERE status IN ('pending', 'retrying');

CREATE INDEX IF NOT EXISTS idx_email_dispatch_queue_company_sector
  ON public.email_dispatch_queue(company_id, sector_slug, created_at DESC);

ALTER TABLE public.email_dispatch_queue ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "email_dispatch_queue_tenant_rls_policy" ON public.email_dispatch_queue;
CREATE POLICY "email_dispatch_queue_tenant_rls_policy"
  ON public.email_dispatch_queue
  FOR ALL
  TO anon, authenticated
  USING (public.is_valid_tenant_company(company_id))
  WITH CHECK (public.is_valid_tenant_company(company_id));

-- ─── 4. INDEX COMPOSITES CIBLÉS DE PERFORMANCE SUR TABLES VOLUMINEUSES ─────────
DO $$
BEGIN
  -- products
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='products' AND column_name='sector_slug') THEN
    CREATE INDEX IF NOT EXISTS idx_products_company_sector_active_name
      ON public.products(company_id, sector_slug, is_active, name);
    CREATE INDEX IF NOT EXISTS idx_products_company_created
      ON public.products(company_id, created_at DESC);
  END IF;

  -- customers
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='customers' AND column_name='sector_slug') THEN
    CREATE INDEX IF NOT EXISTS idx_customers_company_sector_active_name
      ON public.customers(company_id, sector_slug, is_active, name);
    CREATE INDEX IF NOT EXISTS idx_customers_company_created
      ON public.customers(company_id, created_at DESC);
  END IF;

  -- suppliers
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='suppliers' AND column_name='sector_slug') THEN
    CREATE INDEX IF NOT EXISTS idx_suppliers_company_sector_active_name
      ON public.suppliers(company_id, sector_slug, is_active, company_name);
  END IF;

  -- sales_orders
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='sales_orders' AND column_name='sector_slug') THEN
    CREATE INDEX IF NOT EXISTS idx_sales_orders_company_sector_created
      ON public.sales_orders(company_id, sector_slug, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_sales_orders_company_customer_status
      ON public.sales_orders(company_id, customer_id, payment_status);
  END IF;

  -- sales_order_items
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='sales_order_items') THEN
    CREATE INDEX IF NOT EXISTS idx_sales_order_items_order_id
      ON public.sales_order_items(order_id);
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='sales_order_items' AND column_name='company_id') THEN
      CREATE INDEX IF NOT EXISTS idx_sales_order_items_company_product
        ON public.sales_order_items(company_id, product_id);
    END IF;
  END IF;

  -- purchase_orders
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='purchase_orders' AND column_name='sector_slug') THEN
    CREATE INDEX IF NOT EXISTS idx_purchase_orders_company_sector_created
      ON public.purchase_orders(company_id, sector_slug, created_at DESC);
  END IF;

  -- expenses
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='expenses' AND column_name='sector_slug') THEN
    CREATE INDEX IF NOT EXISTS idx_expenses_company_sector_created
      ON public.expenses(company_id, sector_slug, created_at DESC);
  END IF;

  -- caisse_mouvements
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='caisse_mouvements' AND column_name='sector_slug') THEN
    CREATE INDEX IF NOT EXISTS idx_caisse_mouvements_company_sector_created
      ON public.caisse_mouvements(company_id, sector_slug, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_caisse_mouvements_caisse_created
      ON public.caisse_mouvements(caisse_id, created_at DESC);
  END IF;

  -- caisse_sessions
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='caisse_sessions') THEN
    CREATE INDEX IF NOT EXISTS idx_caisse_sessions_company_caisse_statut
      ON public.caisse_sessions(company_id, caisse_id, statut, date_ouverture DESC);
  END IF;

  -- debt_payments
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='debt_payments') THEN
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='debt_payments' AND column_name='sector_code') THEN
      CREATE INDEX IF NOT EXISTS idx_debt_payments_company_sector_date
        ON public.debt_payments(company_id, sector_code, payment_date DESC);
    END IF;
    CREATE INDEX IF NOT EXISTS idx_debt_payments_company_client_date
      ON public.debt_payments(company_id, client_id, payment_date DESC);
  END IF;

  -- audit_logs
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='audit_logs' AND column_name='sector_slug') THEN
    CREATE INDEX IF NOT EXISTS idx_audit_logs_company_sector_created
      ON public.audit_logs(company_id, sector_slug, created_at DESC);
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
