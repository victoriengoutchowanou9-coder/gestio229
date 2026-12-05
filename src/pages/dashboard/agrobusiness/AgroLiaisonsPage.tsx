// =============================================================================
// GESTIO 229 SaaS — Agro-Business : Liaisons Ventes, Achats, Dépenses & Caisse
// Sans double enregistrement (Étape 5)
// =============================================================================

import React, { useState, useEffect, useCallback, useMemo } from 'react'
import {
  Wallet, ShoppingBag, Receipt, ShieldCheck, RefreshCw, Plus, Ban, CheckCircle2, X
} from 'lucide-react'
import { useAuthStore } from '../../../store/authStore'
import { useUIStore } from '../../../store/uiStore'
import { useTenant } from '../../../hooks/useTenant'
import { ModalPortal } from '../../../components/modals'
import {
  AgroExploitation,
  AgroAtelier,
  AgroLot,
  fetchExploitations,
  fetchAteliers,
  fetchAgroLots,
} from '../../../services/agrobusiness/agroCoreService'
import {
  AgroStockCommercialisable,
  AgroReservation,
  CategorieIntrant,
  computeCommercialisableAvailable,
  isBlockedByWithdrawalPeriod,
  fetchStockCommercialisable,
  fetchAgroReservations,
} from '../../../services/agrobusiness/agroStocksService'
import {
  AgroImputationFinanciere,
  computeAtelierFinancialSummary,
  fetchImputationsFinancieres,
  fetchAgroCustomers,
  fetchAgroSuppliers,
  vendreStockCommercialisableAvecLiaison,
  enregistrerChargeOuAchatAtelier,
} from '../../../services/agrobusiness/agroOperationsFinancesService'

type TabLiaison = 'VENTES_AGRO' | 'CHARGES_ACHATS' | 'REGISTRE_ANALYTIQUE'

const fmt = (n: number) => `${Math.round(Number(n) || 0).toLocaleString('fr-FR')} FCFA`
const clsx = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(' ')

export default function AgroLiaisonsPage() {
  const { user } = useAuthStore()
  const { toast } = useUIStore()
  const { companyId } = useTenant()
  const actor = useMemo(
    () => ({ userId: user?.id, userName: user?.full_name || user?.email || 'Agent', userRole: user?.role || 'gerant' }),
    [user]
  )

  const [tab, setTab] = useState<TabLiaison>('VENTES_AGRO')
  const [loading, setLoading] = useState(true)
  const [filterAtelierId, setFilterAtelierId] = useState('')

  const [exploitations, setExploitations] = useState<AgroExploitation[]>([])
  const [ateliers, setAteliers] = useState<AgroAtelier[]>([])
  const [lots, setLots] = useState<AgroLot[]>([])
  const [commercialisables, setCommercialisables] = useState<AgroStockCommercialisable[]>([])
  const [reservations, setReservations] = useState<AgroReservation[]>([])
  const [imputations, setImputations] = useState<AgroImputationFinanciere[]>([])
  const [customers, setCustomers] = useState<Array<{ id: string; name: string; phone?: string }>>([])
  const [suppliers, setSuppliers] = useState<Array<{ id: string; name: string; phone?: string }>>([])

  const [sellItem, setSellItem] = useState<AgroStockCommercialisable | null>(null)
  const [sellForm, setSellForm] = useState({
    quantite: 1,
    prix_unitaire: 0,
    client_id: '',
    client_nom: 'Client Ferme',
    mode_paiement: 'especes' as 'especes' | 'momo' | 'banque' | 'credit',
    reservation_id: '',
    notes: '',
  })

  const [showChargeModal, setShowChargeModal] = useState(false)
  const [chargeForm, setChargeForm] = useState({
    exploitation_id: '',
    atelier_id: '',
    lot_id: '',
    date_operation: new Date().toISOString().slice(0, 10),
    categorie: 'DEPENSE_DIRECTE' as 'DEPENSE_DIRECTE' | 'ACHAT_CHEPTEL' | 'SANTE' | 'ACHAT_INTRANT_STOCK',
    libelle: '',
    montant: 0,
    fournisseur_nom: '',
    mode_paiement: 'espece' as 'espece' | 'mtn_momo' | 'moov' | 'banque' | 'orange_money',
    quantite_intrant: 1,
    unite_intrant: 'sac',
    intrant_categorie: 'ALIMENT_PROVENDE' as CategorieIntrant,
  })

  const loadAll = useCallback(async () => {
    if (!companyId) return
    setLoading(true)
    try {
      const [exp, atl, lts, comm, res, imps, cust, supp] = await Promise.all([
        fetchExploitations(companyId),
        fetchAteliers(companyId),
        fetchAgroLots(companyId),
        fetchStockCommercialisable(companyId),
        fetchAgroReservations(companyId),
        fetchImputationsFinancieres(companyId),
        fetchAgroCustomers(companyId),
        fetchAgroSuppliers(companyId),
      ])
      setExploitations(exp)
      setAteliers(atl)
      setLots(lts)
      setCommercialisables(comm)
      setReservations(res)
      setImputations(imps)
      setCustomers(cust)
      setSuppliers(supp)
      if (exp[0]?.id) setChargeForm((f) => ({ ...f, exploitation_id: f.exploitation_id || exp[0].id }))
    } catch (err: any) {
      toast.error('Erreur chargement liaisons', err.message)
    } finally {
      setLoading(false)
    }
  }, [companyId, toast])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  const summary = useMemo(
    () => computeAtelierFinancialSummary(imputations, filterAtelierId || null),
    [imputations, filterAtelierId]
  )

  const handleConfirmSell = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyId || !sellItem) return
    const resLiee = reservations.find((r) => r.id === sellForm.reservation_id) || null
    try {
      const out = await vendreStockCommercialisableAvecLiaison(
        companyId,
        {
          item: sellItem,
          quantite: Number(sellForm.quantite),
          prix_unitaire: Number(sellForm.prix_unitaire),
          client_id: sellForm.client_id || null,
          client_nom: sellForm.client_nom || 'Client Ferme',
          mode_paiement: sellForm.mode_paiement,
          reservation_liee: resLiee,
          notes: sellForm.notes,
        },
        actor
      )
      toast.success('Vente Agro enregistrée', `${out.orderNumber} (${fmt(out.montantTotal)}) reliée à Ventes, Caisse & Atelier.`)
      setSellItem(null)
      loadAll()
    } catch (err: any) {
      toast.error('Vente refusée', err.message)
    }
  }

  const handleSaveCharge = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyId || !chargeForm.exploitation_id || !chargeForm.libelle.trim()) return
    try {
      await enregistrerChargeOuAchatAtelier(
        companyId,
        {
          ...chargeForm,
          atelier_id: chargeForm.atelier_id || null,
          lot_id: chargeForm.lot_id || null,
          montant: Number(chargeForm.montant),
          quantite_intrant: Number(chargeForm.quantite_intrant),
        },
        actor
      )
      toast.success(
        chargeForm.categorie === 'ACHAT_INTRANT_STOCK' ? 'Achat mis en magasin' : 'Charge imputée',
        'Écriture enregistrée en Caisse/Dépenses sans double comptabilisation.'
      )
      setShowChargeModal(false)
      loadAll()
    } catch (err: any) {
      toast.error('Erreur', err.message)
    }
  }

  const filteredImps = imputations.filter((i) => !filterAtelierId || i.atelier_id === filterAtelierId)

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2.5">
            <Wallet className="w-7 h-7 text-emerald-600" />
            Ventes Agro, Achats & Liaisons Financières
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Commercialisation depuis les quantités libérées, dépenses & approvisionnements reliés aux modules communs sans double charge
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={filterAtelierId}
            onChange={(e) => setFilterAtelierId(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold"
          >
            <option value="">Tous les ateliers</option>
            {ateliers.map((a) => (
              <option key={a.id} value={a.id}>{a.nom}</option>
            ))}
          </select>
          <button
            onClick={loadAll}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold"
          >
            <RefreshCw className={clsx('w-4 h-4', loading && 'animate-spin')} /> Actualiser
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-xs font-bold text-slate-500">Recettes Ventes Imputées</div>
          <div className="text-2xl font-black mt-1 text-emerald-600">{fmt(summary.totalRecettes)}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-xs font-bold text-slate-500">Charges Nettes Imputées</div>
          <div className="text-2xl font-black mt-1 text-rose-600">{fmt(summary.totalCharges)}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-xs font-bold text-slate-500">Résultat Opérationnel</div>
          <div className={clsx('text-2xl font-black mt-1', summary.resultatNet >= 0 ? 'text-emerald-600' : 'text-rose-600')}>
            {fmt(summary.resultatNet)}
          </div>
          <div className="text-[11px] text-slate-400">Marge {summary.margePct}%</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-xs font-bold text-slate-500">Anti-Double Comptabilisation</div>
          <div className="text-2xl font-black mt-1 text-blue-600">{summary.nbEcrituresExcluesAntiDoublon}</div>
          <div className="text-[11px] text-slate-400">{fmt(summary.montantExcluAntiDoublon)} en stock magasin</div>
        </div>
      </div>

      {/* Onglets */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'VENTES_AGRO', label: 'Commercialisation Stock Libéré', icon: ShoppingBag },
          { id: 'CHARGES_ACHATS', label: 'Achats & Dépenses Imputées', icon: Receipt },
          { id: 'REGISTRE_ANALYTIQUE', label: 'Registre Anti-Doublon', icon: ShieldCheck },
        ].map((t) => {
          const Icon = t.icon
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id as TabLiaison)}
              className={clsx(
                'inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition',
                tab === t.id
                  ? 'bg-emerald-600 text-white shadow'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
              )}
            >
              <Icon className="w-4 h-4" /> {t.label}
            </button>
          )
        })}
      </div>

      {/* ONGLET 1 : VENTES SUR STOCK COMMERCIALISABLE */}
      {tab === 'VENTES_AGRO' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-slate-100 dark:border-slate-800 text-xs text-slate-500">
            Seuls les lots libérés dans le <strong>Stock Commercialisable</strong> (hors délai d’attente sanitaire) peuvent être facturés. Chaque vente déduit le stock, crée la facture Ventes et crédite la Caisse/Trésorerie.
          </div>
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 uppercase text-[11px]">
              <tr>
                <th className="p-3 text-left">Référence & Produit</th>
                <th className="p-3 text-right">Libéré</th>
                <th className="p-3 text-right">Réservé / Vendu</th>
                <th className="p-3 text-right">Disponible net</th>
                <th className="p-3 text-right">Prix conseillé</th>
                <th className="p-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {commercialisables.length === 0 ? (
                <tr><td colSpan={6} className="p-6 text-center text-slate-400">Aucun lot libéré pour la commercialisation. Libérez d’abord des quantités dans Stocks & Intrants ou Aviculture/Pisciculture.</td></tr>
              ) : (
                commercialisables.map((c) => {
                  const dispo = computeCommercialisableAvailable(c)
                  const blocked = isBlockedByWithdrawalPeriod(c)
                  return (
                    <tr key={c.id}>
                      <td className="p-3">
                        <div className="font-bold">{c.designation}</div>
                        <div className="text-[11px] text-slate-400">{c.reference} · {c.source_type}</div>
                      </td>
                      <td className="p-3 text-right">{c.quantite_liberee} {c.unite}</td>
                      <td className="p-3 text-right">{c.quantite_reservee} rés. / {c.quantite_vendue} vend.</td>
                      <td className="p-3 text-right font-black text-emerald-600">{dispo} {c.unite}</td>
                      <td className="p-3 text-right font-bold">{fmt(c.prix_unitaire_conseille)}</td>
                      <td className="p-3 text-right">
                        {blocked ? (
                          <span className="inline-flex items-center gap-1 text-rose-600 font-bold text-[11px]"><Ban className="w-3.5 h-3.5" /> Délai attente</span>
                        ) : dispo > 0 ? (
                          <button
                            onClick={() => {
                              setSellItem(c)
                              setSellForm({
                                quantite: Math.min(1, dispo),
                                prix_unitaire: c.prix_unitaire_conseille || 1000,
                                client_id: '',
                                client_nom: 'Client Ferme',
                                mode_paiement: 'especes',
                                reservation_id: '',
                                notes: '',
                              })
                            }}
                            className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white font-bold text-[11px]"
                          >
                            Facturer & Encaisser
                          </button>
                        ) : (
                          <span className="text-slate-400">Épuisé</span>
                        )}
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* ONGLET 2 : CHARGES & ACHATS */}
      {tab === 'CHARGES_ACHATS' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button onClick={() => setShowChargeModal(true)} className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1.5">
              <Plus className="w-4 h-4" /> Enregistrer Achat ou Dépense Imputée
            </button>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 text-xs space-y-2">
            <p className="text-slate-500">
              Tout achat d’intrant stockable crée le lot en magasin et décaisse en Caisse/Dépenses <strong>une seule fois</strong>, tout en restant exclu du P&L atelier jusqu’à sa sortie de consommation réelle.
            </p>
            {filteredImps.filter((i) => i.sens === 'CHARGE').map((i) => (
              <div key={i.id} className="flex justify-between items-center py-2 border-b border-slate-100 dark:border-slate-800 last:border-0">
                <div>
                  <div className="font-bold">{i.libelle}</div>
                  <div className="text-[11px] text-slate-400">{i.date_operation} · {i.reference} · {i.categorie_analytique}</div>
                  {i.est_double_comptabilise_exclu && (
                    <div className="text-[11px] text-blue-600 font-semibold">{i.motif_exclusion}</div>
                  )}
                </div>
                <div className={clsx('font-black', i.est_double_comptabilise_exclu ? 'text-slate-400 line-through' : 'text-rose-600')}>
                  {fmt(i.montant)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ONGLET 3 : REGISTRE ANALYTIQUE ANTI-DOUBLON */}
      {tab === 'REGISTRE_ANALYTIQUE' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 uppercase text-[11px]">
              <tr>
                <th className="p-3 text-left">Date / Réf</th>
                <th className="p-3 text-left">Libellé & Source</th>
                <th className="p-3 text-left">Catégorie</th>
                <th className="p-3 text-right">Montant</th>
                <th className="p-3 text-center">Imputation P&L</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredImps.length === 0 ? (
                <tr><td colSpan={5} className="p-6 text-center text-slate-400">Aucune écriture analytique enregistrée.</td></tr>
              ) : (
                filteredImps.map((i) => (
                  <tr key={i.id}>
                    <td className="p-3"><div className="font-bold">{i.date_operation}</div><div className="text-[11px] text-slate-400">{i.reference}</div></td>
                    <td className="p-3"><div>{i.libelle}</div><div className="text-[11px] text-slate-400">{i.source_module}</div></td>
                    <td className="p-3">{i.categorie_analytique}</td>
                    <td className={clsx('p-3 text-right font-black', i.sens === 'RECETTE' ? 'text-emerald-600' : 'text-rose-600')}>
                      {i.sens === 'RECETTE' ? '+' : '-'}{fmt(i.montant)}
                    </td>
                    <td className="p-3 text-center">
                      {i.est_double_comptabilise_exclu ? (
                        <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 text-[10px] font-bold">Exclu (Anti-doublon)</span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-emerald-600 font-bold text-[11px]"><CheckCircle2 className="w-3.5 h-3.5" /> Imputé</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* MODALE VENTE COMMERCIALISABLE */}
      {sellItem && (
        <ModalPortal isOpen={Boolean(sellItem)} onClose={() => setSellItem(null)}>
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form onSubmit={handleConfirmSell} className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 space-y-4 border border-slate-200 dark:border-slate-800">
              <div className="flex justify-between items-center">
                <h3 className="font-black text-base">Vendre — {sellItem.designation}</h3>
                <button type="button" onClick={() => setSellItem(null)}><X className="w-5 h-5" /></button>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div><label className="font-bold block mb-1">Quantité ({sellItem.unite})</label><input type="number" step="0.01" required value={sellForm.quantite} onChange={(e) => setSellForm({ ...sellForm, quantite: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800" /></div>
                <div><label className="font-bold block mb-1">Prix unitaire (FCFA)</label><input type="number" required value={sellForm.prix_unitaire} onChange={(e) => setSellForm({ ...sellForm, prix_unitaire: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800" /></div>
                <div className="col-span-2">
                  <label className="font-bold block mb-1">Client (existant ou libre)</label>
                  <select
                    value={sellForm.client_id}
                    onChange={(e) => {
                      const c = customers.find((x) => x.id === e.target.value)
                      setSellForm({ ...sellForm, client_id: e.target.value, client_nom: c ? c.name : sellForm.client_nom })
                    }}
                    className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800 mb-2"
                  >
                    <option value="">-- Client comptoir / libre --</option>
                    {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                  <input value={sellForm.client_nom} onChange={(e) => setSellForm({ ...sellForm, client_nom: e.target.value })} placeholder="Nom du client" className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800" />
                </div>
                <div className="col-span-2"><label className="font-bold block mb-1">Mode de règlement</label><select value={sellForm.mode_paiement} onChange={(e) => setSellForm({ ...sellForm, mode_paiement: e.target.value as any })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800"><option value="especes">Espèces (Caisse)</option><option value="momo">Mobile Money</option><option value="banque">Virement / Banque</option><option value="credit">À Crédit Client</option></select></div>
              </div>
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 text-xs font-bold text-emerald-700">
                Total TTC : {fmt(Number(sellForm.quantite) * Number(sellForm.prix_unitaire))}
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setSellItem(null)} className="px-4 py-2 rounded-xl border text-xs font-bold">Annuler</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Valider Vente & Caisse</button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {/* MODALE CHARGE / ACHAT */}
      {showChargeModal && (
        <ModalPortal isOpen={showChargeModal} onClose={() => setShowChargeModal(false)}>
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form onSubmit={handleSaveCharge} className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-6 space-y-4 border border-slate-200 dark:border-slate-800 max-h-[90vh] overflow-y-auto">
              <div className="flex justify-between items-center">
                <h3 className="font-black text-base">Enregistrer Achat ou Dépense Imputée</h3>
                <button type="button" onClick={() => setShowChargeModal(false)}><X className="w-5 h-5" /></button>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div><label className="font-bold block mb-1">Exploitation *</label><select required value={chargeForm.exploitation_id} onChange={(e) => setChargeForm({ ...chargeForm, exploitation_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800"><option value="">-- Choisir --</option>{exploitations.map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}</select></div>
                <div><label className="font-bold block mb-1">Atelier</label><select value={chargeForm.atelier_id} onChange={(e) => setChargeForm({ ...chargeForm, atelier_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800"><option value="">-- Global --</option>{ateliers.map((a) => <option key={a.id} value={a.id}>{a.nom}</option>)}</select></div>
                <div><label className="font-bold block mb-1">Nature</label><select value={chargeForm.categorie} onChange={(e) => setChargeForm({ ...chargeForm, categorie: e.target.value as any })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800"><option value="DEPENSE_DIRECTE">Dépense directe atelier</option><option value="ACHAT_INTRANT_STOCK">Achat intrants / aliments stockés magasin</option><option value="ACHAT_CHEPTEL">Achat poussins / alevins / cheptel</option><option value="SANTE">Soins & Vétérinaire</option></select></div>
                <div><label className="font-bold block mb-1">Lot lié</label><select value={chargeForm.lot_id} onChange={(e) => setChargeForm({ ...chargeForm, lot_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800"><option value="">-- Aucun --</option>{lots.map((l) => <option key={l.id} value={l.id}>{l.libelle}</option>)}</select></div>
                <div className="col-span-2"><label className="font-bold block mb-1">Libellé *</label><input required value={chargeForm.libelle} onChange={(e) => setChargeForm({ ...chargeForm, libelle: e.target.value })} placeholder="Ex: Achat 20 sacs Maïs / Eau & Électricité poulailler" className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800" /></div>
                <div><label className="font-bold block mb-1">Montant total (FCFA) *</label><input type="number" required value={chargeForm.montant} onChange={(e) => setChargeForm({ ...chargeForm, montant: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800" /></div>
                <div><label className="font-bold block mb-1">Mode paiement</label><select value={chargeForm.mode_paiement} onChange={(e) => setChargeForm({ ...chargeForm, mode_paiement: e.target.value as any })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800"><option value="espece">Espèces</option><option value="mtn_momo">MTN MoMo</option><option value="moov">Moov Money</option><option value="banque">Banque</option></select></div>
                <div className="col-span-2"><label className="font-bold block mb-1">Fournisseur</label><input list="agro-supp-list" value={chargeForm.fournisseur_nom} onChange={(e) => setChargeForm({ ...chargeForm, fournisseur_nom: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800" /><datalist id="agro-supp-list">{suppliers.map((s) => <option key={s.id} value={s.name} />)}</datalist></div>
                {chargeForm.categorie === 'ACHAT_INTRANT_STOCK' && (
                  <>
                    <div><label className="font-bold block mb-1">Qté entrée magasin</label><input type="number" step="0.1" value={chargeForm.quantite_intrant} onChange={(e) => setChargeForm({ ...chargeForm, quantite_intrant: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800" /></div>
                    <div><label className="font-bold block mb-1">Unité</label><input value={chargeForm.unite_intrant} onChange={(e) => setChargeForm({ ...chargeForm, unite_intrant: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800" /></div>
                  </>
                )}
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowChargeModal(false)} className="px-4 py-2 rounded-xl border text-xs font-bold">Annuler</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Valider Charge / Achat</button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}
    </div>
  )
}
