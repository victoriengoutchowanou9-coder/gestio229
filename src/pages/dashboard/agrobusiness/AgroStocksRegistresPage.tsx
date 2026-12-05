// =============================================================================
// GESTIO 229 SaaS — Agro-Business & Élevage : Stocks à 3 Registres + Intrants (Étape 3)
// 1. Stock vivant / cheptel (jamais vendable automatiquement)
// 2. Stock de production (récoltes, œufs, pêches, tri & état)
// 3. Stock commercialisable (quantités explicitement libérées & réservations)
// 4. Aliments, intrants, sorties atelier (anti-double charge) & inventaires
// =============================================================================

import React, { useState, useEffect, useCallback, useMemo } from 'react'
import {
  Package, Sprout, CheckCircle2, AlertTriangle, Plus, RefreshCw,
  ArrowRight, BookmarkCheck, ClipboardCheck, ShieldAlert, X, Ban, Layers
} from 'lucide-react'
import { useAuthStore } from '../../../store/authStore'
import { useUIStore } from '../../../store/uiStore'
import { useTenant } from '../../../hooks/useTenant'
import { ModalPortal } from '../../../components/modals'
import { showModal } from '../../../components/modals/CustomModalGestio'
import {
  AgroExploitation,
  AgroAtelier,
  AgroInstallation,
  AgroLot,
  fetchExploitations,
  fetchAteliers,
  fetchInstallations,
  fetchAgroLots,
  canPerformAgroAction,
} from '../../../services/agrobusiness/agroCoreService'
import {
  AgroStockVivantMouvement,
  AgroStockProduction,
  AgroStockCommercialisable,
  AgroReservation,
  AgroIntrantLot,
  AgroIntrantMouvement,
  AgroInventaire,
  TypeMouvementVivant,
  CategorieProduction,
  EtatProduitProduction,
  CategorieIntrant,
  computeLotVivantSummary,
  computeCommercialisableAvailable,
  isBlockedByWithdrawalPeriod,
  computeAgroStocksAlerts,
  fetchVivantMouvements,
  fetchStockProduction,
  fetchStockCommercialisable,
  fetchAgroReservations,
  fetchIntrantsLots,
  fetchIntrantsMouvements,
  fetchAgroInventaires,
  enregistrerMouvementVivant,
  libererCheptelPourVente,
  enregistrerStockProduction,
  transfererProductionVersCommercialisable,
  creerReservationCommercialisable,
  annulerReservationCommercialisable,
  creerLotIntrant,
  enregistrerMouvementIntrant,
  validerInventairePhysique,
} from '../../../services/agrobusiness/agroStocksService'
import clsx from 'clsx'

type StockTab = 'VIVANT' | 'PRODUCTION' | 'COMMERCIALISABLE' | 'INTRANTS_INVENTAIRES'

const today = () => new Date().toISOString().slice(0, 10)
const fmtMoney = (n: number) => `${new Intl.NumberFormat('fr-FR').format(Math.round(n || 0))} FCFA`

export const AgroStocksRegistresPage: React.FC = () => {
  const { user } = useAuthStore()
  const { toast } = useUIStore()
  const { companyId } = useTenant()

  const actor = useMemo(() => ({
    userId: user?.id || null,
    userName: user?.full_name || 'Utilisateur',
    userRole: user?.role || 'utilisateur',
  }), [user])

  const canLibererVente = canPerformAgroAction(user, 'validate_transfert')
  const canExceptionSortie = canPerformAgroAction(user, 'validate_transfert')

  const [activeTab, setActiveTab] = useState<StockTab>('VIVANT')
  const [loading, setLoading] = useState(true)
  const [filterExpId, setFilterExpId] = useState<string>('ALL')

  const [exploitations, setExploitations] = useState<AgroExploitation[]>([])
  const [ateliers, setAteliers] = useState<AgroAtelier[]>([])
  const [installations, setInstallations] = useState<AgroInstallation[]>([])
  const [lots, setLots] = useState<AgroLot[]>([])
  const [vivantMvts, setVivantMvts] = useState<AgroStockVivantMouvement[]>([])
  const [productions, setProductions] = useState<AgroStockProduction[]>([])
  const [commercialisables, setCommercialisables] = useState<AgroStockCommercialisable[]>([])
  const [reservations, setReservations] = useState<AgroReservation[]>([])
  const [intrants, setIntrants] = useState<AgroIntrantLot[]>([])
  const [intrantMvts, setIntrantMvts] = useState<AgroIntrantMouvement[]>([])
  const [inventaires, setInventaires] = useState<AgroInventaire[]>([])

  // Modales
  const [vivantModalLot, setVivantModalLot] = useState<AgroLot | null>(null)
  const [vivantForm, setVivantForm] = useState({
    type_mouvement: 'MORTALITE' as TypeMouvementVivant,
    quantite: 1,
    poids_total_kg: 0,
    motif: '',
  })

  const [libererLot, setLibererLot] = useState<AgroLot | null>(null)
  const [libererForm, setLibererForm] = useState({
    quantite: 1,
    poids_moyen_kg: 0,
    prix_unitaire_conseille: 0,
    cout_revient_unitaire: 0,
    delai_attente_jusqu_au: '',
    notes: '',
  })

  const [showProdModal, setShowProdModal] = useState(false)
  const [prodForm, setProdForm] = useState({
    exploitation_id: '',
    atelier_id: '',
    lot_id: '',
    categorie_production: 'OEUFS' as CategorieProduction,
    designation: '',
    etat_produit: 'TRIE' as EtatProduitProduction,
    calibre_ou_qualite: '',
    date_collecte: today(),
    unite: 'plateau',
    quantite_brute: 0,
    quantite_commercialisable_triee: 0,
    quantite_cassee_ou_declassee: 0,
    quantite_autoconsommee: 0,
    quantite_perdue: 0,
    cout_revient_unitaire: 0,
    notes: '',
  })

  const [transferProd, setTransferProd] = useState<AgroStockProduction | null>(null)
  const [transferProdQty, setTransferProdQty] = useState<number>(0)
  const [transferProdPrix, setTransferProdPrix] = useState<number>(0)

  const [reserverItem, setReserverItem] = useState<AgroStockCommercialisable | null>(null)
  const [reserverForm, setReserverForm] = useState({
    clientNom: '',
    clientTel: '',
    quantite: 1,
    prixUnitaire: 0,
    dateLivraisonPrevue: today(),
    notes: '',
  })

  const [showIntrantModal, setShowIntrantModal] = useState(false)
  const [intrantForm, setIntrantForm] = useState({
    exploitation_id: '',
    installation_id: '',
    code_article: '',
    designation: '',
    categorie: 'ALIMENT_PROVENDE' as CategorieIntrant,
    numero_lot: '',
    fournisseur_nom: '',
    unite: 'sac',
    quantite_initiale: 10,
    seuil_alerte: 3,
    cout_unitaire: 0,
    date_achat: today(),
    date_peremption: '',
    delai_securite_jours: 0,
  })

  const [sortieIntrant, setSortieIntrant] = useState<AgroIntrantLot | null>(null)
  const [sortieForm, setSortieForm] = useState({
    type_mouvement: 'SORTIE_ATELIER' as AgroIntrantMouvement['type_mouvement'],
    sens: 'SORTIE' as 'ENTREE' | 'SORTIE',
    quantite: 1,
    atelier_destination_id: '',
    lot_destination_id: '',
    motif: '',
    autorisation_exceptionnelle: false,
  })

  const [showInvModal, setShowInvModal] = useState(false)
  const [invForm, setInvForm] = useState({
    registre: 'VIVANT' as AgroInventaire['registre'],
    targetId: '',
    stock_physique: 0,
    motif_ecart: '',
    piece_justificative: '',
    date_inventaire: today(),
  })

  const loadAll = useCallback(async () => {
    if (!companyId) return
    setLoading(true)
    try {
      const [expL, atlL, instL, lotL, vivL, prdL, comL, resL, intL, intMvtL, invL] = await Promise.all([
        fetchExploitations(companyId),
        fetchAteliers(companyId),
        fetchInstallations(companyId),
        fetchAgroLots(companyId),
        fetchVivantMouvements(companyId),
        fetchStockProduction(companyId),
        fetchStockCommercialisable(companyId),
        fetchAgroReservations(companyId),
        fetchIntrantsLots(companyId),
        fetchIntrantsMouvements(companyId),
        fetchAgroInventaires(companyId),
      ])
      setExploitations(expL)
      setAteliers(atlL)
      setInstallations(instL)
      setLots(lotL)
      setVivantMvts(vivL)
      setProductions(prdL)
      setCommercialisables(comL)
      setReservations(resL)
      setIntrants(intL)
      setIntrantMvts(intMvtL)
      setInventaires(invL)
    } catch (err: any) {
      toast.error('Erreur chargement stocks', err.message)
    } finally {
      setLoading(false)
    }
  }, [companyId, toast])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  const expMap = useMemo(() => new Map(exploitations.map((e) => [e.id, e.nom])), [exploitations])
  const atlMap = useMemo(() => new Map(ateliers.map((a) => [a.id, a.nom])), [ateliers])

  const filteredLots = useMemo(
    () => (filterExpId === 'ALL' ? lots : lots.filter((l) => l.exploitation_id === filterExpId)),
    [lots, filterExpId]
  )

  const lotsWithSummary = useMemo(
    () =>
      filteredLots.map((lot) => ({
        lot,
        summary: computeLotVivantSummary(lot, vivantMvts, commercialisables, inventaires),
      })),
    [filteredLots, vivantMvts, commercialisables, inventaires]
  )

  const filteredProds = useMemo(
    () => (filterExpId === 'ALL' ? productions : productions.filter((p) => p.exploitation_id === filterExpId)),
    [productions, filterExpId]
  )

  const filteredComms = useMemo(
    () => (filterExpId === 'ALL' ? commercialisables : commercialisables.filter((c) => c.exploitation_id === filterExpId)),
    [commercialisables, filterExpId]
  )

  const filteredIntrants = useMemo(
    () => (filterExpId === 'ALL' ? intrants : intrants.filter((i) => i.exploitation_id === filterExpId)),
    [intrants, filterExpId]
  )

  const alerts = useMemo(
    () => computeAgroStocksAlerts(filteredIntrants, filteredComms),
    [filteredIntrants, filteredComms]
  )

  // ── Handlers Vivant ───────────────────────────────────────────────────────
  const handleSaveVivantMvt = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyId || !vivantModalLot || vivantForm.quantite <= 0) return
    const isPlus = ['ENTREE_INITIALE', 'ENTREE_COMPLEMENTAIRE', 'NAISSANCE', 'TRANSFERT_ENTRANT'].includes(
      vivantForm.type_mouvement
    )
    try {
      await enregistrerMouvementVivant(
        companyId,
        {
          exploitation_id: vivantModalLot.exploitation_id,
          atelier_id: vivantModalLot.atelier_id,
          installation_id: vivantModalLot.installation_id || null,
          lot_id: vivantModalLot.id,
          type_mouvement: vivantForm.type_mouvement,
          sens: isPlus ? 'PLUS' : 'MOINS',
          quantite: Number(vivantForm.quantite),
          unite: vivantModalLot.unite,
          poids_total_kg: Number(vivantForm.poids_total_kg) || 0,
          cout_unitaire: 0,
          date_mouvement: new Date().toISOString(),
          motif: vivantForm.motif || vivantForm.type_mouvement,
          responsable_nom: actor.userName,
          statut_validation: 'VALIDE',
        },
        actor
      )
      toast.success('Mouvement cheptel enregistré', `${vivantForm.type_mouvement} (${vivantForm.quantite} ${vivantModalLot.unite})`)
      setVivantModalLot(null)
      loadAll()
    } catch (err: any) {
      toast.error('Erreur', err.message)
    }
  }

  const handleLibererVente = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyId || !libererLot) return
    const summary = computeLotVivantSummary(libererLot, vivantMvts, commercialisables, inventaires)
    try {
      await libererCheptelPourVente(
        companyId,
        {
          lot: libererLot,
          summary,
          quantite: Number(libererForm.quantite),
          poidsMoyenKg: Number(libererForm.poids_moyen_kg) || undefined,
          prixUnitaireConseille: Number(libererForm.prix_unitaire_conseille) || 0,
          coutRevientUnitaire: Number(libererForm.cout_revient_unitaire) || 0,
          delaiAttenteJusquAu: libererForm.delai_attente_jusqu_au || null,
          notes: libererForm.notes,
        },
        actor,
        user
      )
      toast.success('Lot libéré à la vente', `${libererForm.quantite} ${libererLot.unite} transférés au registre commercialisable.`)
      setLibererLot(null)
      loadAll()
    } catch (err: any) {
      toast.error('Libération refusée', err.message)
    }
  }

  // ── Handlers Production ───────────────────────────────────────────────────
  const handleSaveProd = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyId || !prodForm.exploitation_id || !prodForm.atelier_id || !prodForm.designation.trim()) {
      toast.error('Champs requis', 'Exploitation, atelier et désignation sont obligatoires.')
      return
    }
    try {
      await enregistrerStockProduction(
        companyId,
        {
          exploitation_id: prodForm.exploitation_id,
          atelier_id: prodForm.atelier_id,
          installation_id: null,
          lot_id: prodForm.lot_id || null,
          categorie_production: prodForm.categorie_production,
          designation: prodForm.designation.trim(),
          etat_produit: prodForm.etat_produit,
          calibre_ou_qualite: prodForm.calibre_ou_qualite,
          date_collecte: prodForm.date_collecte,
          unite: prodForm.unite,
          quantite_brute: Number(prodForm.quantite_brute) || 0,
          quantite_commercialisable_triee: Number(prodForm.quantite_commercialisable_triee) || 0,
          quantite_cassee_ou_declassee: Number(prodForm.quantite_cassee_ou_declassee) || 0,
          quantite_autoconsommee: Number(prodForm.quantite_autoconsommee) || 0,
          quantite_transformee: 0,
          quantite_perdue: Number(prodForm.quantite_perdue) || 0,
          cout_revient_unitaire: Number(prodForm.cout_revient_unitaire) || 0,
          responsable_nom: actor.userName,
          notes: prodForm.notes,
        },
        actor
      )
      toast.success('Production enregistrée', `Entrée au registre de production : ${prodForm.designation}`)
      setShowProdModal(false)
      loadAll()
    } catch (err: any) {
      toast.error('Erreur', err.message)
    }
  }

  const handleTransferProdToComm = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyId || !transferProd) return
    try {
      await transfererProductionVersCommercialisable(
        companyId,
        transferProd,
        Number(transferProdQty),
        Number(transferProdPrix),
        actor
      )
      toast.success('Transféré vers commercialisable', `${transferProdQty} ${transferProd.unite} libérés pour la vente.`)
      setTransferProd(null)
      loadAll()
    } catch (err: any) {
      toast.error('Transfert refusé', err.message)
    }
  }

  // ── Handlers Réservations ─────────────────────────────────────────────────
  const handleCreateReservation = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyId || !reserverItem || !reserverForm.clientNom.trim()) return
    try {
      await creerReservationCommercialisable(companyId, reserverItem, reserverForm, actor)
      toast.success('Réservation enregistrée', `${reserverForm.quantite} ${reserverItem.unite} réservés pour ${reserverForm.clientNom}.`)
      setReserverItem(null)
      loadAll()
    } catch (err: any) {
      toast.error('Réservation refusée', err.message)
    }
  }

  const handleCancelReservation = async (res: AgroReservation) => {
    if (!companyId) return
    const item = commercialisables.find((c) => c.id === res.commercialisable_id)
    if (!item) return
    const ok = await showModal({
      title: 'Annuler cette réservation ?',
      message: `Réservation ${res.reference} (${res.quantite} ${res.unite} pour ${res.client_nom})`,
      confirmText: 'Annuler réservation',
      type: 'warning',
    })
    if (!ok) return
    await annulerReservationCommercialisable(companyId, res, item, actor)
    toast.success('Réservation annulée', 'La quantité redevient disponible à la vente.')
    loadAll()
  }

  // ── Handlers Intrants & Inventaires ───────────────────────────────────────
  const handleSaveIntrant = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyId || !intrantForm.exploitation_id || !intrantForm.designation.trim()) {
      toast.error('Champs requis', 'Exploitation et désignation obligatoires.')
      return
    }
    try {
      await creerLotIntrant(
        companyId,
        {
          exploitation_id: intrantForm.exploitation_id,
          installation_id: intrantForm.installation_id || null,
          product_id: null,
          code_article: intrantForm.code_article,
          designation: intrantForm.designation.trim(),
          categorie: intrantForm.categorie,
          numero_lot: intrantForm.numero_lot,
          fournisseur_nom: intrantForm.fournisseur_nom,
          unite: intrantForm.unite,
          quantite_initiale: Number(intrantForm.quantite_initiale) || 0,
          quantite_disponible: Number(intrantForm.quantite_initiale) || 0,
          seuil_alerte: Number(intrantForm.seuil_alerte) || 0,
          cout_unitaire: Number(intrantForm.cout_unitaire) || 0,
          date_achat: intrantForm.date_achat,
          date_peremption: intrantForm.date_peremption || null,
          delai_securite_jours: Number(intrantForm.delai_securite_jours) || 0,
        },
        actor
      )
      toast.success('Lot intrant enregistré', `${intrantForm.designation} ajouté au magasin.`)
      setShowIntrantModal(false)
      loadAll()
    } catch (err: any) {
      toast.error('Erreur', err.message)
    }
  }

  const handleSaveSortieIntrant = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyId || !sortieIntrant) return
    try {
      await enregistrerMouvementIntrant(
        companyId,
        sortieIntrant,
        {
          type_mouvement: sortieForm.type_mouvement,
          sens: sortieForm.sens,
          quantite: Number(sortieForm.quantite),
          atelier_destination_id: sortieForm.atelier_destination_id || null,
          lot_destination_id: sortieForm.lot_destination_id || null,
          motif: sortieForm.motif || sortieForm.type_mouvement,
          autorisation_exceptionnelle: sortieForm.autorisation_exceptionnelle,
        },
        actor,
        user
      )
      toast.success('Mouvement intrant validé', 'Stock magasin et consommation atelier mis à jour sans double charge.')
      setSortieIntrant(null)
      loadAll()
    } catch (err: any) {
      toast.error('Sortie bloquée', err.message)
    }
  }

  const handleSaveInventaire = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyId || !invForm.targetId) {
      toast.error('Sélection requise', 'Sélectionnez le lot ou l’intrant à inventorier.')
      return
    }
    try {
      if (invForm.registre === 'VIVANT') {
        const found = lotsWithSummary.find((x) => x.lot.id === invForm.targetId)
        if (!found) return
        await validerInventairePhysique(
          companyId,
          {
            exploitation_id: found.lot.exploitation_id,
            atelier_id: found.lot.atelier_id,
            installation_id: found.lot.installation_id || null,
            lot_id: found.lot.id,
            registre: 'VIVANT',
            designation: found.lot.libelle,
            unite: found.lot.unite,
            stock_theorique: found.summary.effectifTheorique,
            stock_physique: Number(invForm.stock_physique),
            valeur_unitaire: 0,
            motif_ecart: invForm.motif_ecart,
            piece_justificative: invForm.piece_justificative,
            date_inventaire: invForm.date_inventaire,
          },
          actor
        )
      } else {
        const intrant = intrants.find((i) => i.id === invForm.targetId)
        if (!intrant) return
        await validerInventairePhysique(
          companyId,
          {
            exploitation_id: intrant.exploitation_id,
            installation_id: intrant.installation_id || null,
            intrant_lot: intrant,
            registre: 'INTRANT_ALIMENT',
            designation: `${intrant.designation} (${intrant.numero_lot})`,
            unite: intrant.unite,
            stock_theorique: intrant.quantite_disponible,
            stock_physique: Number(invForm.stock_physique),
            valeur_unitaire: intrant.cout_unitaire,
            motif_ecart: invForm.motif_ecart,
            piece_justificative: invForm.piece_justificative,
            date_inventaire: invForm.date_inventaire,
          },
          actor
        )
      }
      toast.success('Inventaire validé', 'Comptage physique enregistré et historique d’écart conservé.')
      setShowInvModal(false)
      loadAll()
    } catch (err: any) {
      toast.error('Erreur inventaire', err.message)
    }
  }

  return (
    <div className="space-y-6 pb-10">
      {/* En-tête */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center flex-shrink-0">
            <Package className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-black text-slate-900 dark:text-white">
              Stocks Agro-Business — 3 Registres Séparés & Intrants
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Séparation stricte : Cheptel Vivant ≠ Stock de Production ≠ Stock Commercialisable Libéré ≠ Aliments/Intrants
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={filterExpId}
            onChange={(e) => setFilterExpId(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
          >
            <option value="ALL">Toutes exploitations</option>
            {exploitations.map((e) => <option key={e.id} value={e.id}>{e.nom}</option>)}
          </select>
          <button
            onClick={loadAll}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
          >
            <RefreshCw className={clsx('w-3.5 h-3.5', loading && 'animate-spin')} />
            Actualiser
          </button>
        </div>
      </div>

      {/* Alertes rapides */}
      {(alerts.intrantsCritiques.length > 0 || alerts.intrantsPeremptionProche.length > 0 || alerts.lotsBloquesSanitaire.length > 0) && (
        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-2xl p-4 flex flex-wrap items-center gap-4 text-xs text-amber-800 dark:text-amber-300">
          <AlertTriangle className="w-5 h-5 flex-shrink-0" />
          {alerts.intrantsCritiques.length > 0 && (
            <span><strong>{alerts.intrantsCritiques.length}</strong> intrant(s)/aliment(s) sous seuil critique</span>
          )}
          {alerts.intrantsPeremptionProche.length > 0 && (
            <span><strong>{alerts.intrantsPeremptionProche.length}</strong> lot(s) proche(s) de péremption (&le; 30j)</span>
          )}
          {alerts.lotsBloquesSanitaire.length > 0 && (
            <span><strong>{alerts.lotsBloquesSanitaire.length}</strong> lot(s) bloqué(s) en délai d’attente sanitaire</span>
          )}
        </div>
      )}

      {/* 4 Onglets */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        {[
          { key: 'VIVANT', label: `1. Stock Vivant / Cheptel (${lotsWithSummary.length})`, icon: Sprout },
          { key: 'PRODUCTION', label: `2. Stock de Production (${filteredProds.length})`, icon: Layers },
          { key: 'COMMERCIALISABLE', label: `3. Stock Commercialisable (${filteredComms.length})`, icon: BookmarkCheck },
          { key: 'INTRANTS_INVENTAIRES', label: `4. Aliments, Intrants & Inventaires (${filteredIntrants.length})`, icon: ClipboardCheck },
        ].map((t) => {
          const Icon = t.icon
          const active = activeTab === t.key
          return (
            <button
              key={t.key}
              onClick={() => setActiveTab(t.key as StockTab)}
              className={clsx(
                'inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition',
                active
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-50'
              )}
            >
              <Icon className="w-4 h-4" />
              {t.label}
            </button>
          )
        })}
      </div>

      {/* ONGLET 1 : STOCK VIVANT / CHEPTEL */}
      {activeTab === 'VIVANT' && (
        <div className="space-y-4">
          <div className="bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900 rounded-2xl p-3 text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-emerald-600 flex-shrink-0" />
            <span>
              Règle métier : l’effectif vivant présent n’est <strong>jamais</strong> automatiquement disponible à la vente. Seules les quantités explicitement libérées par un responsable autorisé alimentent le stock commercialisable.
            </span>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 uppercase font-bold">
                  <tr>
                    <th className="p-3.5">Lot / Bande</th>
                    <th className="p-3.5 text-right">Initial</th>
                    <th className="p-3.5 text-right">Mortalités / Réf.</th>
                    <th className="p-3.5 text-right">Présent Théorique</th>
                    <th className="p-3.5 text-right">Dernier Physique (Écart)</th>
                    <th className="p-3.5 text-right">Libéré Vente</th>
                    <th className="p-3.5 text-right">Disponible Net</th>
                    <th className="p-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {lotsWithSummary.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="p-8 text-center text-slate-400">
                        Aucun lot/bande créé. Créez d’abord un lot depuis « Exploitations & Installations ».
                      </td>
                    </tr>
                  ) : (
                    lotsWithSummary.map(({ lot, summary }) => (
                      <tr key={lot.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="p-3.5">
                          <div className="font-mono text-[11px] font-bold text-emerald-700">{lot.code_lot}</div>
                          <div className="font-bold text-slate-900 dark:text-white">{lot.libelle}</div>
                          <div className="text-[11px] text-slate-400">
                            {expMap.get(lot.exploitation_id)} • {atlMap.get(lot.atelier_id)}
                          </div>
                        </td>
                        <td className="p-3.5 text-right font-mono">{summary.effectifInitial} {lot.unite}</td>
                        <td className="p-3.5 text-right">
                          <div className="text-rose-600 font-bold">{summary.mortalites} ({summary.tauxMortalitePct}%)</div>
                          <div className="text-[11px] text-slate-400">Réf: {summary.reformes} | Disp: {summary.disparitions}</div>
                        </td>
                        <td className="p-3.5 text-right font-mono font-black text-slate-900 dark:text-white">
                          {summary.effectifTheorique} {lot.unite}
                        </td>
                        <td className="p-3.5 text-right">
                          {summary.effectifPhysique !== null ? (
                            <div>
                              <span className="font-mono font-bold">{summary.effectifPhysique}</span>{' '}
                              <span className={clsx('text-[11px] font-bold', summary.ecartInventaire === 0 ? 'text-emerald-600' : 'text-amber-600')}>
                                ({summary.ecartInventaire! >= 0 ? `+${summary.ecartInventaire}` : summary.ecartInventaire})
                              </span>
                              <div className="text-[10px] text-slate-400">{summary.dateDernierInventaire}</div>
                            </div>
                          ) : (
                            <span className="text-slate-400 italic">Non inventorié</span>
                          )}
                        </td>
                        <td className="p-3.5 text-right font-mono text-indigo-700 font-bold">
                          {summary.quantiteLiberee} {lot.unite}
                        </td>
                        <td className="p-3.5 text-right font-mono font-black text-emerald-700">
                          {summary.quantiteDisponibleVente} {lot.unite}
                        </td>
                        <td className="p-3.5 text-right space-x-1.5 whitespace-nowrap">
                          <button
                            onClick={() => {
                              setVivantModalLot(lot)
                              setVivantForm({ type_mouvement: 'MORTALITE', quantite: 1, poids_total_kg: 0, motif: '' })
                            }}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-bold text-[11px]"
                          >
                            + Mouvement
                          </button>
                          {canLibererVente && (
                            <button
                              onClick={() => {
                                setLibererLot(lot)
                                setLibererForm({
                                  quantite: Math.min(10, summary.effectifTheorique || 1),
                                  poids_moyen_kg: 0,
                                  prix_unitaire_conseille: 0,
                                  cout_revient_unitaire: 0,
                                  delai_attente_jusqu_au: '',
                                  notes: '',
                                })
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px]"
                            >
                              Libérer à la vente
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ONGLET 2 : STOCK DE PRODUCTION */}
      {activeTab === 'PRODUCTION' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-500">
              Œufs collectés, poissons pêchés, récoltes agricoles ou produits transformés avant libération à la vente.
            </p>
            <button
              onClick={() => {
                if (exploitations.length === 0) {
                  toast.warning('Exploitation requise', 'Créez d’abord une exploitation et un atelier.')
                  return
                }
                const firstExp = exploitations[0].id
                const firstAtl = ateliers.find((a) => a.exploitation_id === firstExp)?.id || ''
                setProdForm({
                  exploitation_id: firstExp,
                  atelier_id: firstAtl,
                  lot_id: '',
                  categorie_production: 'OEUFS',
                  designation: '',
                  etat_produit: 'TRIE',
                  calibre_ou_qualite: '',
                  date_collecte: today(),
                  unite: 'plateau',
                  quantite_brute: 0,
                  quantite_commercialisable_triee: 0,
                  quantite_cassee_ou_declassee: 0,
                  quantite_autoconsommee: 0,
                  quantite_perdue: 0,
                  cout_revient_unitaire: 0,
                  notes: '',
                })
                setShowProdModal(true)
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold"
            >
              <Plus className="w-4 h-4" />
              Enregistrer Production / Récolte
            </button>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 uppercase font-bold">
                  <tr>
                    <th className="p-3.5">Réf. / Date</th>
                    <th className="p-3.5">Désignation & État</th>
                    <th className="p-3.5 text-right">Brut</th>
                    <th className="p-3.5 text-right">Trié Vendable</th>
                    <th className="p-3.5 text-right">Cassé / Perdu</th>
                    <th className="p-3.5 text-right">Déjà Libéré</th>
                    <th className="p-3.5 text-right">Reste à Libérer</th>
                    <th className="p-3.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredProds.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="p-8 text-center text-slate-400">Aucune production enregistrée.</td>
                    </tr>
                  ) : (
                    filteredProds.map((p) => {
                      const reste = Math.max(0, Number(p.quantite_commercialisable_triee) - Number(p.quantite_deja_liberee))
                      return (
                        <tr key={p.id}>
                          <td className="p-3.5">
                            <div className="font-mono font-bold text-[11px]">{p.reference}</div>
                            <div className="text-[11px] text-slate-400">{p.date_collecte}</div>
                          </td>
                          <td className="p-3.5">
                            <div className="font-bold">{p.designation}</div>
                            <div className="text-[11px] text-slate-500">{p.categorie_production} • {p.etat_produit}</div>
                          </td>
                          <td className="p-3.5 text-right font-mono">{p.quantite_brute} {p.unite}</td>
                          <td className="p-3.5 text-right font-mono font-bold text-indigo-700">{p.quantite_commercialisable_triee} {p.unite}</td>
                          <td className="p-3.5 text-right font-mono text-rose-600">{Number(p.quantite_cassee_ou_declassee) + Number(p.quantite_perdue)} {p.unite}</td>
                          <td className="p-3.5 text-right font-mono">{p.quantite_deja_liberee} {p.unite}</td>
                          <td className="p-3.5 text-right font-mono font-black text-emerald-700">{reste} {p.unite}</td>
                          <td className="p-3.5 text-right">
                            {reste > 0 && canLibererVente && (
                              <button
                                onClick={() => {
                                  setTransferProd(p)
                                  setTransferProdQty(reste)
                                  setTransferProdPrix(0)
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-bold"
                              >
                                <ArrowRight className="w-3 h-3" /> Libérer
                              </button>
                            )}
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ONGLET 3 : STOCK COMMERCIALISABLE & RÉSERVATIONS */}
      {activeTab === 'COMMERCIALISABLE' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
            <div className="p-4 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-xs font-bold uppercase text-slate-600 dark:text-slate-300">
                Lots libérés pour la commercialisation
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 uppercase font-bold">
                  <tr>
                    <th className="p-3.5">Réf. / Source</th>
                    <th className="p-3.5">Désignation</th>
                    <th className="p-3.5 text-right">Libéré</th>
                    <th className="p-3.5 text-right">Réservé</th>
                    <th className="p-3.5 text-right">Vendu</th>
                    <th className="p-3.5 text-right">Disponible Net</th>
                    <th className="p-3.5 text-right">PU Conseillé</th>
                    <th className="p-3.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredComms.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="p-8 text-center text-slate-400">
                        Aucun lot libéré à la vente pour le moment.
                      </td>
                    </tr>
                  ) : (
                    filteredComms.map((c) => {
                      const dispo = computeCommercialisableAvailable(c)
                      const blocked = isBlockedByWithdrawalPeriod(c)
                      return (
                        <tr key={c.id}>
                          <td className="p-3.5">
                            <div className="font-mono font-bold text-[11px]">{c.reference}</div>
                            <div className="text-[11px] text-slate-400">{c.source_type}</div>
                          </td>
                          <td className="p-3.5">
                            <div className="font-bold">{c.designation}</div>
                            <div className="text-[11px] text-slate-400">
                              Libéré par {c.libere_par_nom} le {String(c.date_liberation).slice(0, 10)}
                            </div>
                            {blocked && (
                              <span className="inline-block mt-1 px-2 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px] font-bold">
                                Bloqué délai sanitaire ({c.delai_attente_jusqu_au})
                              </span>
                            )}
                          </td>
                          <td className="p-3.5 text-right font-mono">{c.quantite_liberee} {c.unite}</td>
                          <td className="p-3.5 text-right font-mono text-amber-600 font-bold">{c.quantite_reservee} {c.unite}</td>
                          <td className="p-3.5 text-right font-mono">{c.quantite_vendue} {c.unite}</td>
                          <td className="p-3.5 text-right font-mono font-black text-emerald-700">{dispo} {c.unite}</td>
                          <td className="p-3.5 text-right font-mono">{fmtMoney(c.prix_unitaire_conseille)}</td>
                          <td className="p-3.5 text-right">
                            {dispo > 0 && !blocked && (
                              <button
                                onClick={() => {
                                  setReserverItem(c)
                                  setReserverForm({
                                    clientNom: '',
                                    clientTel: '',
                                    quantite: Math.min(1, dispo),
                                    prixUnitaire: c.prix_unitaire_conseille,
                                    dateLivraisonPrevue: today(),
                                    notes: '',
                                  })
                                }}
                                className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-[11px] font-bold"
                              >
                                Réserver
                              </button>
                            )}
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
            <div className="p-4 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-xs font-bold uppercase text-slate-600 dark:text-slate-300">
                Réservations actives ({reservations.filter((r) => r.statut === 'ACTIVE').length})
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 uppercase font-bold">
                  <tr>
                    <th className="p-3">Réf.</th>
                    <th className="p-3">Client</th>
                    <th className="p-3 text-right">Quantité</th>
                    <th className="p-3">Livraison prévue</th>
                    <th className="p-3">Statut</th>
                    <th className="p-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {reservations.length === 0 ? (
                    <tr><td colSpan={6} className="p-6 text-center text-slate-400">Aucune réservation.</td></tr>
                  ) : (
                    reservations.map((r) => (
                      <tr key={r.id}>
                        <td className="p-3 font-mono font-bold">{r.reference}</td>
                        <td className="p-3 font-bold">{r.client_nom} {r.client_tel ? `(${r.client_tel})` : ''}</td>
                        <td className="p-3 text-right font-mono">{r.quantite} {r.unite}</td>
                        <td className="p-3">{r.date_livraison_prevue || '—'}</td>
                        <td className="p-3">
                          <span className={clsx('px-2 py-0.5 rounded-full text-[10px] font-bold', r.statut === 'ACTIVE' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600')}>
                            {r.statut}
                          </span>
                        </td>
                        <td className="p-3 text-right">
                          {r.statut === 'ACTIVE' && (
                            <button onClick={() => handleCancelReservation(r)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 text-[11px] font-bold">
                              <Ban className="w-3 h-3" /> Annuler
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ONGLET 4 : ALIMENTS, INTRANTS & INVENTAIRES */}
      {activeTab === 'INTRANTS_INVENTAIRES' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-500">
              Magasin central intrants/aliments : les sorties vers ateliers imputent la consommation sans double comptabilisation financière.
            </p>
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  if (exploitations.length === 0) {
                    toast.warning('Exploitation requise', 'Créez d’abord une exploitation.')
                    return
                  }
                  setIntrantForm({
                    exploitation_id: exploitations[0].id,
                    installation_id: '',
                    code_article: '',
                    designation: '',
                    categorie: 'ALIMENT_PROVENDE',
                    numero_lot: '',
                    fournisseur_nom: '',
                    unite: 'sac',
                    quantite_initiale: 10,
                    seuil_alerte: 3,
                    cout_unitaire: 0,
                    date_achat: today(),
                    date_peremption: '',
                    delai_securite_jours: 0,
                  })
                  setShowIntrantModal(true)
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold"
              >
                <Plus className="w-4 h-4" /> Entrée Lot Intrant
              </button>
              <button
                onClick={() => {
                  setInvForm({
                    registre: 'VIVANT',
                    targetId: lotsWithSummary[0]?.lot.id || '',
                    stock_physique: lotsWithSummary[0]?.summary.effectifTheorique || 0,
                    motif_ecart: '',
                    piece_justificative: '',
                    date_inventaire: today(),
                  })
                  setShowInvModal(true)
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold"
              >
                <ClipboardCheck className="w-4 h-4" /> Nouvel Inventaire
              </button>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 uppercase font-bold">
                  <tr>
                    <th className="p-3.5">Lot / Article</th>
                    <th className="p-3.5">Catégorie</th>
                    <th className="p-3.5 text-right">Disponible</th>
                    <th className="p-3.5 text-right">Coût Unit.</th>
                    <th className="p-3.5">Péremption</th>
                    <th className="p-3.5">Statut</th>
                    <th className="p-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredIntrants.length === 0 ? (
                    <tr><td colSpan={7} className="p-8 text-center text-slate-400">Aucun lot d’intrant enregistré.</td></tr>
                  ) : (
                    filteredIntrants.map((i) => (
                      <tr key={i.id}>
                        <td className="p-3.5">
                          <div className="font-mono text-[11px] text-slate-500">{i.code_article} • Lot {i.numero_lot}</div>
                          <div className="font-bold">{i.designation}</div>
                          {i.fournisseur_nom && <div className="text-[11px] text-slate-400">Fourn. : {i.fournisseur_nom}</div>}
                        </td>
                        <td className="p-3.5">{i.categorie}</td>
                        <td className="p-3.5 text-right font-mono font-black">{i.quantite_disponible} {i.unite}</td>
                        <td className="p-3.5 text-right font-mono">{fmtMoney(i.cout_unitaire)}</td>
                        <td className="p-3.5">{i.date_peremption || '—'}</td>
                        <td className="p-3.5">
                          <span className={clsx('px-2 py-0.5 rounded-full text-[10px] font-bold', i.statut === 'DISPONIBLE' ? 'bg-emerald-100 text-emerald-800' : i.statut === 'STOCK_BAS' ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-700')}>
                            {i.statut}
                          </span>
                        </td>
                        <td className="p-3.5 text-right space-x-1.5">
                          <button
                            onClick={() => {
                              setSortieIntrant(i)
                              setSortieForm({
                                type_mouvement: 'SORTIE_ATELIER',
                                sens: 'SORTIE',
                                quantite: 1,
                                atelier_destination_id: ateliers.find((a) => a.exploitation_id === i.exploitation_id)?.id || '',
                                lot_destination_id: '',
                                motif: 'Distribution atelier',
                                autorisation_exceptionnelle: false,
                              })
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-bold"
                          >
                            Sortie Atelier
                          </button>
                          <button
                            onClick={() => {
                              setSortieIntrant(i)
                              setSortieForm({
                                type_mouvement: 'RETOUR_MAGASIN',
                                sens: 'ENTREE',
                                quantite: 1,
                                atelier_destination_id: '',
                                lot_destination_id: '',
                                motif: 'Retour au magasin',
                                autorisation_exceptionnelle: false,
                              })
                            }}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold"
                          >
                            Retour
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Historique Inventaires */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
            <div className="p-4 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-xs font-bold uppercase text-slate-600 dark:text-slate-300">
                Inventaires physiques & écarts ({inventaires.length}) • Mouvements intrants ({intrantMvts.length})
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 uppercase font-bold">
                  <tr>
                    <th className="p-3">Réf. / Date</th>
                    <th className="p-3">Registre & Élément</th>
                    <th className="p-3 text-right">Théorique</th>
                    <th className="p-3 text-right">Physique</th>
                    <th className="p-3 text-right">Écart</th>
                    <th className="p-3">Motif & Responsable</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {inventaires.length === 0 ? (
                    <tr><td colSpan={6} className="p-6 text-center text-slate-400">Aucun inventaire réalisé.</td></tr>
                  ) : (
                    inventaires.map((inv) => (
                      <tr key={inv.id}>
                        <td className="p-3">
                          <div className="font-mono font-bold">{inv.reference}</div>
                          <div className="text-[11px] text-slate-400">{inv.date_inventaire}</div>
                        </td>
                        <td className="p-3">
                          <div className="font-bold">{inv.designation}</div>
                          <div className="text-[11px] text-slate-400">{inv.registre}</div>
                        </td>
                        <td className="p-3 text-right font-mono">{inv.stock_theorique} {inv.unite}</td>
                        <td className="p-3 text-right font-mono font-bold">{inv.stock_physique} {inv.unite}</td>
                        <td className={clsx('p-3 text-right font-mono font-black', inv.ecart === 0 ? 'text-emerald-600' : 'text-rose-600')}>
                          {inv.ecart >= 0 ? `+${inv.ecart}` : inv.ecart} {inv.unite}
                        </td>
                        <td className="p-3">
                          <div>{inv.motif_ecart}</div>
                          <div className="text-[11px] text-slate-400">Par {inv.responsable_nom}</div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ─── MODALES ────────────────────────────────────────────────────────── */}
      {vivantModalLot && (
        <ModalPortal isOpen={Boolean(vivantModalLot)} onClose={() => setVivantModalLot(null)}>
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form onSubmit={handleSaveVivantMvt} className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <h3 className="font-black text-base">Mouvement Cheptel — {vivantModalLot.libelle}</h3>
                <button type="button" onClick={() => setVivantModalLot(null)}><X className="w-5 h-5" /></button>
              </div>
              <div className="space-y-3 text-xs">
                <div>
                  <label className="font-bold block mb-1">Type de mouvement</label>
                  <select value={vivantForm.type_mouvement} onChange={(e) => setVivantForm({ ...vivantForm, type_mouvement: e.target.value as TypeMouvementVivant })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                    <option value="MORTALITE">Mortalité (-)</option>
                    <option value="REFORME">Réforme (-)</option>
                    <option value="DISPARITION">Disparition / Échappée (-)</option>
                    <option value="ABATTAGE">Abattage (-)</option>
                    <option value="VENTE_VIVANT">Vente directe vivant (-)</option>
                    <option value="NAISSANCE">Naissance / Éclosion (+)</option>
                    <option value="ENTREE_COMPLEMENTAIRE">Entrée complémentaire (+)</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold block mb-1">Quantité ({vivantModalLot.unite}) *</label>
                    <input required type="number" step="0.01" min="0.01" value={vivantForm.quantite} onChange={(e) => setVivantForm({ ...vivantForm, quantite: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                  </div>
                  <div>
                    <label className="font-bold block mb-1">Poids total (kg)</label>
                    <input type="number" step="0.01" value={vivantForm.poids_total_kg} onChange={(e) => setVivantForm({ ...vivantForm, poids_total_kg: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                  </div>
                </div>
                <div>
                  <label className="font-bold block mb-1">Motif / Observation *</label>
                  <input required value={vivantForm.motif} onChange={(e) => setVivantForm({ ...vivantForm, motif: e.target.value })} placeholder="Cause observée / justificatif..." className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setVivantModalLot(null)} className="px-4 py-2 rounded-xl border text-xs font-bold">Annuler</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Valider</button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {libererLot && (
        <ModalPortal isOpen={Boolean(libererLot)} onClose={() => setLibererLot(null)}>
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form onSubmit={handleLibererVente} className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <h3 className="font-black text-base">Libérer pour Commercialisation — {libererLot.libelle}</h3>
                <button type="button" onClick={() => setLibererLot(null)}><X className="w-5 h-5" /></button>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="font-bold block mb-1">Quantité libérée ({libererLot.unite}) *</label>
                  <input required type="number" step="0.01" min="0.01" value={libererForm.quantite} onChange={(e) => setLibererForm({ ...libererForm, quantite: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Poids moyen (kg)</label>
                  <input type="number" step="0.01" value={libererForm.poids_moyen_kg} onChange={(e) => setLibererForm({ ...libererForm, poids_moyen_kg: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Prix vente conseillé</label>
                  <input type="number" value={libererForm.prix_unitaire_conseille} onChange={(e) => setLibererForm({ ...libererForm, prix_unitaire_conseille: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Coût revient unitaire</label>
                  <input type="number" value={libererForm.cout_revient_unitaire} onChange={(e) => setLibererForm({ ...libererForm, cout_revient_unitaire: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div className="col-span-2">
                  <label className="font-bold block mb-1">Fin délai d’attente sanitaire (si applicable)</label>
                  <input type="date" value={libererForm.delai_attente_jusqu_au} onChange={(e) => setLibererForm({ ...libererForm, delai_attente_jusqu_au: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setLibererLot(null)} className="px-4 py-2 rounded-xl border text-xs font-bold">Annuler</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Confirmer Libération</button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {showProdModal && (
        <ModalPortal isOpen={showProdModal} onClose={() => setShowProdModal(false)}>
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form onSubmit={handleSaveProd} className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between">
                <h3 className="font-black text-base">Entrée Stock de Production</h3>
                <button type="button" onClick={() => setShowProdModal(false)}><X className="w-5 h-5" /></button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="font-bold block mb-1">Exploitation *</label>
                  <select required value={prodForm.exploitation_id} onChange={(e) => setProdForm({ ...prodForm, exploitation_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                    {exploitations.map((exp) => <option key={exp.id} value={exp.id}>{exp.nom}</option>)}
                  </select>
                </div>
                <div>
                  <label className="font-bold block mb-1">Atelier *</label>
                  <select required value={prodForm.atelier_id} onChange={(e) => setProdForm({ ...prodForm, atelier_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                    <option value="">— Choisir —</option>
                    {ateliers.filter((a) => a.exploitation_id === prodForm.exploitation_id).map((a) => (
                      <option key={a.id} value={a.id}>{a.nom}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-bold block mb-1">Catégorie</label>
                  <select value={prodForm.categorie_production} onChange={(e) => setProdForm({ ...prodForm, categorie_production: e.target.value as CategorieProduction })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                    <option value="OEUFS">Œufs collectés</option>
                    <option value="POISSON_PECHE">Poissons pêchés</option>
                    <option value="RECOLTE_AGRICOLE">Récolte agricole</option>
                    <option value="LAIT">Lait</option>
                    <option value="CARCASSE_ABATTUE">Animaux abattus</option>
                    <option value="PRODUIT_TRANSFORME">Produit transformé</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold block mb-1">État</label>
                  <select value={prodForm.etat_produit} onChange={(e) => setProdForm({ ...prodForm, etat_produit: e.target.value as EtatProduitProduction })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                    <option value="BRUT">Brut</option>
                    <option value="FRAIS">Frais</option>
                    <option value="SECHE">Séché</option>
                    <option value="TRIE">Trié</option>
                    <option value="CALIBRE">Calibré</option>
                    <option value="CONDITIONNE">Conditionné</option>
                    <option value="PRET_VENTE">Prêt à la vente</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold block mb-1">Désignation *</label>
                  <input required value={prodForm.designation} onChange={(e) => setProdForm({ ...prodForm, designation: e.target.value })} placeholder="Œufs gros calibre, Maïs grain sec..." className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Unité</label>
                  <input value={prodForm.unite} onChange={(e) => setProdForm({ ...prodForm, unite: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Quantité brute</label>
                  <input type="number" step="0.01" value={prodForm.quantite_brute} onChange={(e) => setProdForm({ ...prodForm, quantite_brute: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Quantité triée vendable *</label>
                  <input required type="number" step="0.01" value={prodForm.quantite_commercialisable_triee} onChange={(e) => setProdForm({ ...prodForm, quantite_commercialisable_triee: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Cassés / Déclassés</label>
                  <input type="number" step="0.01" value={prodForm.quantite_cassee_ou_declassee} onChange={(e) => setProdForm({ ...prodForm, quantite_cassee_ou_declassee: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Pertes post-récolte</label>
                  <input type="number" step="0.01" value={prodForm.quantite_perdue} onChange={(e) => setProdForm({ ...prodForm, quantite_perdue: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowProdModal(false)} className="px-4 py-2 rounded-xl border text-xs font-bold">Annuler</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Enregistrer</button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {transferProd && (
        <ModalPortal isOpen={Boolean(transferProd)} onClose={() => setTransferProd(null)}>
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form onSubmit={handleTransferProdToComm} className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <h3 className="font-black text-base">Transférer vers Stock Commercialisable</h3>
                <button type="button" onClick={() => setTransferProd(null)}><X className="w-5 h-5" /></button>
              </div>
              <p className="text-xs text-slate-500">{transferProd.designation} — Unité : {transferProd.unite}</p>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="font-bold block mb-1">Quantité à libérer *</label>
                  <input required type="number" step="0.01" min="0.01" value={transferProdQty} onChange={(e) => setTransferProdQty(Number(e.target.value))} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Prix unitaire conseillé</label>
                  <input type="number" value={transferProdPrix} onChange={(e) => setTransferProdPrix(Number(e.target.value))} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setTransferProd(null)} className="px-4 py-2 rounded-xl border text-xs font-bold">Annuler</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Transférer</button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {reserverItem && (
        <ModalPortal isOpen={Boolean(reserverItem)} onClose={() => setReserverItem(null)}>
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form onSubmit={handleCreateReservation} className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <h3 className="font-black text-base">Réserver — {reserverItem.designation}</h3>
                <button type="button" onClick={() => setReserverItem(null)}><X className="w-5 h-5" /></button>
              </div>
              <div className="space-y-3 text-xs">
                <div>
                  <label className="font-bold block mb-1">Client *</label>
                  <input required value={reserverForm.clientNom} onChange={(e) => setReserverForm({ ...reserverForm, clientNom: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold block mb-1">Quantité ({reserverItem.unite}) *</label>
                    <input required type="number" step="0.01" min="0.01" value={reserverForm.quantite} onChange={(e) => setReserverForm({ ...reserverForm, quantite: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                  </div>
                  <div>
                    <label className="font-bold block mb-1">Date livraison</label>
                    <input type="date" value={reserverForm.dateLivraisonPrevue} onChange={(e) => setReserverForm({ ...reserverForm, dateLivraisonPrevue: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                  </div>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setReserverItem(null)} className="px-4 py-2 rounded-xl border text-xs font-bold">Annuler</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold">Confirmer Réservation</button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {showIntrantModal && (
        <ModalPortal isOpen={showIntrantModal} onClose={() => setShowIntrantModal(false)}>
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form onSubmit={handleSaveIntrant} className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between">
                <h3 className="font-black text-base">Entrée Magasin — Lot Intrant / Aliment</h3>
                <button type="button" onClick={() => setShowIntrantModal(false)}><X className="w-5 h-5" /></button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="font-bold block mb-1">Exploitation *</label>
                  <select required value={intrantForm.exploitation_id} onChange={(e) => setIntrantForm({ ...intrantForm, exploitation_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                    {exploitations.map((exp) => <option key={exp.id} value={exp.id}>{exp.nom}</option>)}
                  </select>
                </div>
                <div>
                  <label className="font-bold block mb-1">Catégorie</label>
                  <select value={intrantForm.categorie} onChange={(e) => setIntrantForm({ ...intrantForm, categorie: e.target.value as CategorieIntrant })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                    <option value="ALIMENT_PROVENDE">Aliment / Provende</option>
                    <option value="MATIERE_PREMIERE">Matière première</option>
                    <option value="SEMENCE_PLANT">Semence / Plant</option>
                    <option value="ENGRAIS_AMENDEMENT">Engrais / Amendement</option>
                    <option value="PHYTOSANITAIRE">Produit phytosanitaire</option>
                    <option value="VETERINAIRE">Produit vétérinaire</option>
                    <option value="EMBALLAGE">Emballage / Plateaux</option>
                    <option value="CONSOMMABLE">Consommable</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="font-bold block mb-1">Désignation *</label>
                  <input required value={intrantForm.designation} onChange={(e) => setIntrantForm({ ...intrantForm, designation: e.target.value })} placeholder="Provende Démarrage 50kg, Engrais NPK..." className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Numéro de lot</label>
                  <input value={intrantForm.numero_lot} onChange={(e) => setIntrantForm({ ...intrantForm, numero_lot: e.target.value })} placeholder="Auto si vide" className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Unité</label>
                  <input value={intrantForm.unite} onChange={(e) => setIntrantForm({ ...intrantForm, unite: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Quantité initiale *</label>
                  <input required type="number" step="0.01" min="0.01" value={intrantForm.quantite_initiale} onChange={(e) => setIntrantForm({ ...intrantForm, quantite_initiale: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Coût unitaire (FCFA)</label>
                  <input type="number" value={intrantForm.cout_unitaire} onChange={(e) => setIntrantForm({ ...intrantForm, cout_unitaire: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Seuil alerte</label>
                  <input type="number" step="0.01" value={intrantForm.seuil_alerte} onChange={(e) => setIntrantForm({ ...intrantForm, seuil_alerte: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Date limite / Péremption</label>
                  <input type="date" value={intrantForm.date_peremption} onChange={(e) => setIntrantForm({ ...intrantForm, date_peremption: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowIntrantModal(false)} className="px-4 py-2 rounded-xl border text-xs font-bold">Annuler</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Enregistrer Lot</button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {sortieIntrant && (
        <ModalPortal isOpen={Boolean(sortieIntrant)} onClose={() => setSortieIntrant(null)}>
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form onSubmit={handleSaveSortieIntrant} className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <h3 className="font-black text-base">
                  {sortieForm.sens === 'SORTIE' ? 'Sortie vers Atelier' : 'Retour au Magasin'} — {sortieIntrant.designation}
                </h3>
                <button type="button" onClick={() => setSortieIntrant(null)}><X className="w-5 h-5" /></button>
              </div>
              <p className="text-xs text-slate-500">Disponible magasin : <strong>{sortieIntrant.quantite_disponible} {sortieIntrant.unite}</strong></p>
              <div className="space-y-3 text-xs">
                {sortieForm.sens === 'SORTIE' && (
                  <div>
                    <label className="font-bold block mb-1">Atelier destination</label>
                    <select value={sortieForm.atelier_destination_id} onChange={(e) => setSortieForm({ ...sortieForm, atelier_destination_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                      <option value="">— Choisir —</option>
                      {ateliers.map((a) => <option key={a.id} value={a.id}>{a.nom}</option>)}
                    </select>
                  </div>
                )}
                <div>
                  <label className="font-bold block mb-1">Quantité ({sortieIntrant.unite}) *</label>
                  <input required type="number" step="0.01" min="0.01" value={sortieForm.quantite} onChange={(e) => setSortieForm({ ...sortieForm, quantite: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Motif *</label>
                  <input required value={sortieForm.motif} onChange={(e) => setSortieForm({ ...sortieForm, motif: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                {sortieForm.sens === 'SORTIE' && sortieForm.quantite > sortieIntrant.quantite_disponible && canExceptionSortie && (
                  <label className="flex items-center gap-2 text-rose-700 font-bold">
                    <input type="checkbox" checked={sortieForm.autorisation_exceptionnelle} onChange={(e) => setSortieForm({ ...sortieForm, autorisation_exceptionnelle: e.target.checked })} />
                    Autorisation exceptionnelle traçable (dépassement du stock disponible)
                  </label>
                )}
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setSortieIntrant(null)} className="px-4 py-2 rounded-xl border text-xs font-bold">Annuler</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Valider</button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {showInvModal && (
        <ModalPortal isOpen={showInvModal} onClose={() => setShowInvModal(false)}>
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form onSubmit={handleSaveInventaire} className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <h3 className="font-black text-base">Inventaire Physique & Contrôle d’Écart</h3>
                <button type="button" onClick={() => setShowInvModal(false)}><X className="w-5 h-5" /></button>
              </div>
              <div className="space-y-3 text-xs">
                <div>
                  <label className="font-bold block mb-1">Registre</label>
                  <select
                    value={invForm.registre}
                    onChange={(e) => {
                      const reg = e.target.value as AgroInventaire['registre']
                      setInvForm({
                        ...invForm,
                        registre: reg,
                        targetId: reg === 'VIVANT' ? (lotsWithSummary[0]?.lot.id || '') : (intrants[0]?.id || ''),
                      })
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    <option value="VIVANT">Cheptel Vivant</option>
                    <option value="INTRANT_ALIMENT">Aliments & Intrants</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold block mb-1">Élément à compter *</label>
                  <select value={invForm.targetId} onChange={(e) => setInvForm({ ...invForm, targetId: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                    {invForm.registre === 'VIVANT'
                      ? lotsWithSummary.map(({ lot, summary }) => (
                          <option key={lot.id} value={lot.id}>
                            {lot.libelle} (Théo : {summary.effectifTheorique} {lot.unite})
                          </option>
                        ))
                      : intrants.map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.designation} (Théo : {i.quantite_disponible} {i.unite})
                          </option>
                        ))}
                  </select>
                </div>
                <div>
                  <label className="font-bold block mb-1">Stock physique compté *</label>
                  <input required type="number" step="0.01" min="0" value={invForm.stock_physique} onChange={(e) => setInvForm({ ...invForm, stock_physique: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Motif de l’écart (obligatoire si écart ≠ 0)</label>
                  <input value={invForm.motif_ecart} onChange={(e) => setInvForm({ ...invForm, motif_ecart: e.target.value })} placeholder="Ex: mortalité non déclarée, perte pesée..." className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Pièce justificative</label>
                  <input value={invForm.piece_justificative} onChange={(e) => setInvForm({ ...invForm, piece_justificative: e.target.value })} placeholder="PV comptage, fiche magasin..." className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent" />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowInvModal(false)} className="px-4 py-2 rounded-xl border text-xs font-bold">Annuler</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Valider Inventaire</button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}
    </div>
  )
}

export default AgroStocksRegistresPage
