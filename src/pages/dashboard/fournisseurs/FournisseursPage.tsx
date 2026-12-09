// =============================================================================
// GESTIO 229 SaaS — Achats, Fournisseurs & Approvisionnements
// Bons de Commande (Brouillon -> À valider -> Validé -> Rejeté -> Commandé -> Réceptionné)
// Réception BL (Règle B.1 : Entrée Stock Magasin), Impression BL et Suivi des dettes
// =============================================================================

import React, { useState, useEffect, useCallback, useMemo } from 'react'
import { useParams } from 'react-router-dom'
import {
  Truck, Plus, Search, CheckCircle, Clock, AlertCircle, FileText,
  Printer, ArrowUpRight, DollarSign, RefreshCw, X, ShieldAlert, Check,
  Send, Ban, PackageCheck
} from 'lucide-react'
import { supabase } from '../../../lib/supabase'
import { useAuthStore } from '../../../store/authStore'
import { useUIStore } from '../../../store/uiStore'
import { useTenant } from '../../../hooks/useTenant'
import { debitCoffreFort } from '../../../lib/supabaseTenant'
import { getActiveSectorSlug, filterItemsForSector, withSectorMeta } from '../../../lib/sectorClient'
import { PurchaseOrderModal, ReceiveBlModal, ModalPortal, NewSupplierModal } from '../../../components/modals'
import { formatFCFA } from '../../../utils/tax'
import { logAuditEvent } from '../../../services/auditService'
import { enregistrerMouvementCaisse } from '../../../services/caisseSectorService'
import { comptabiliserAchatAuto } from '../../../services/compta_auto'
import clsx from 'clsx'

const fmt = (n: number) => formatFCFA(n)

export interface Supplier {
  id: string
  company_id?: string
  code: string
  company_name: string
  name: string
  contact_person?: string
  ifu_number?: string
  phone: string
  email?: string
  address?: string
  city?: string
  country?: string
  current_payable: number
  current_debt: number
  payment_terms_days: number
  is_active: boolean
  created_at?: string
  updated_at?: string
}

type BCStatus = 'BROUILLON' | 'A_VALIDER' | 'VALIDE' | 'REJETE' | 'COMMANDE' | 'RECEPTIONNE'

interface PurchaseOrderItem {
  productId: string
  productName: string
  ucdUnit: string
  qty: number
  unitPrice: number
  total: number
}

interface PurchaseOrder {
  id: string
  reference: string
  date: string
  supplierId: string
  supplierName: string
  productId: string
  productName: string
  productCode?: string
  ucdUnit: string
  qtyOrderedUcd: number
  unitPriceUcd: number
  totalTtc: number
  status: BCStatus
  circuit?: 'BAR' | 'CUISINE'
  signatures: {
    magasinier: string
    gerant?: string
  }
  items?: PurchaseOrderItem[]
}

interface ReceptionRecordItem {
  productId: string
  productName: string
  ucdUnit: string
  qtyOrdered: number
  receivedQty: number
  ecart: number
}

interface ReceptionRecord {
  id: string
  bcReference: string
  blRef: string
  date: string
  supplierName: string
  productName: string
  qtyOrdered: number
  qtyReceived: number
  ecart: number
  status: 'CONFORME' | 'NON_CONFORME'
  circuit?: 'BAR' | 'CUISINE'
  notes?: string
  items?: ReceptionRecordItem[]
}

export const FournisseursPage: React.FC = () => {
  const { company, user } = useAuthStore()
  const { toast } = useUIStore()
  const { companyId, sectorSlug, supabaseTenant } = useTenant()
  const currentSectorSlug = sectorSlug

  const isRestaurant = currentSectorSlug === 'restaurant' || currentSectorSlug === 'bar-restaurant-maquis' || currentSectorSlug === 'bar' || currentSectorSlug === 'maquis' || currentSectorSlug === 'fastfood'
  const [circuitFournisseur, setCircuitFournisseur] = useState<'BAR' | 'CUISINE'>('BAR')

  const [activeTab, setActiveTab] = useState<'bc' | 'reception' | 'fournisseurs'>('bc')

  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([])
  const [receptions, setReceptions] = useState<ReceptionRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')

  // Modals
  const [showNewSupplierModal, setShowNewSupplierModal] = useState(false)
  const [showPoModal, setShowPoModal] = useState(false)
  const [showReceiveModal, setShowReceiveModal] = useState(false)
  const [selectedPoForReceive, setSelectedPoForReceive] = useState<PurchaseOrder | null>(null)

  // Impression BC / BL
  const [printedPo, setPrintedPo] = useState<PurchaseOrder | null>(null)
  const [printedBl, setPrintedBl] = useState<ReceptionRecord | null>(null)

  // Règlement dette fournisseur
  const [showPaymentModal, setShowPaymentModal] = useState(false)
  const [selectedSupplierForPay, setSelectedSupplierForPay] = useState<Supplier | null>(null)
  const [paymentAmount, setPaymentAmount] = useState<number>(0)
  const [paymentMode, setPaymentMode] = useState<'especes' | 'momo' | 'banque' | 'virement' | 'cheque'>('banque')
  const [isProcessingPayment, setIsProcessingPayment] = useState(false)

  // Déclaration nouvelle dette fournisseur
  const [showNewDebtModal, setShowNewDebtModal] = useState(false)
  const [newDebtSupplierId, setNewDebtSupplierId] = useState('')
  const [newDebtRef, setNewDebtRef] = useState('')
  const [newDebtAmount, setNewDebtAmount] = useState<number>(0)
  const [newDebtDueDate, setNewDebtDueDate] = useState('')

  // Chargement réel depuis Supabase (table suppliers & purchase_orders) avec isolation stricte
  const loadData = useCallback(async () => {
    if (!companyId) return
    setLoading(true)
    try {
      const [{ data: sData, error: sErr }, { data: poData, error: poErr }, bcRes] = await Promise.all([
        supabaseTenant('suppliers')
          .select('id, company_id, code, company_name, name, contact_person, ifu_number, phone, email, address, city, country, current_payable, current_debt, payment_terms_days, is_active, sector_slug, notes, created_at, updated_at')
          .order('company_name')
          .limit(250),
        supabaseTenant('purchase_orders')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(200),
        Promise.resolve(
          supabaseTenant('bons_commande')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(200)
        ).catch((errBc) => {
          console.warn('[FournisseursPage] Notice fetch bons_commande:', errBc)
          return { data: null }
        })
      ])

      if (sErr) throw sErr

      let allPo = (poData && !poErr) ? [...poData] : []
      const bcList = (bcRes as any)?.data
      if (bcList && bcList.length > 0) {
        const existingRefs = new Set(allPo.map((p: any) => p.order_number || p.reference))
        bcList.forEach((bc: any) => {
          const ref = bc.reference || bc.numero_bc
          if (!existingRefs.has(ref)) {
            allPo.push({
              id: bc.id,
              order_number: ref,
              reference: ref,
              created_at: bc.created_at || bc.date_commande,
              supplier_id: bc.fournisseur_id,
              supplier_name: bc.fournisseur_nom,
              total_amount: bc.total_ttc,
              status: bc.statut,
              notes: bc.notes,
              sector_slug: bc.sector_slug,
              circuit: bc.circuit
            })
            existingRefs.add(ref)
          }
        })
      }

      // Isolation stricte par sous-logiciel : filtrer par secteur
      const sectorSuppliers = filterItemsForSector(sData || [], currentSectorSlug)
      const sectorPo = filterItemsForSector(allPo, currentSectorSlug)

      const mappedSuppliers: Supplier[] = sectorSuppliers.map((s: any) => ({
        id: s.id,
        company_id: s.company_id,
        code: s.code || `FOURN-${s.id.slice(0, 4)}`,
        company_name: s.company_name || s.name || 'Fournisseur inconnu',
        name: s.company_name || s.name || 'Fournisseur inconnu',
        contact_person: s.contact_person || '',
        ifu_number: s.ifu_number || '',
        phone: s.phone || '',
        email: s.email || '',
        address: s.address || '',
        city: s.city || 'Cotonou',
        country: s.country || 'Bénin',
        current_payable: Number(s.current_payable || s.current_debt || 0),
        current_debt: Number(s.current_payable || s.current_debt || 0),
        payment_terms_days: Number(s.payment_terms_days || 30),
        is_active: s.is_active ?? true,
        created_at: s.created_at,
        updated_at: s.updated_at
      }))

      setSuppliers(mappedSuppliers)

      if (sectorPo.length > 0) {
        const mappedPo: PurchaseOrder[] = sectorPo.map((p: any) => {
          let detectedCircuit: 'BAR' | 'CUISINE' | undefined = undefined
          if (p.circuit) detectedCircuit = p.circuit
          else if (p.sector_meta?.circuit) detectedCircuit = p.sector_meta.circuit
          else if (p.notes && typeof p.notes === 'string') {
            if (p.notes.includes('[CUISINE]') || p.notes.includes('Circuit: CUISINE')) detectedCircuit = 'CUISINE'
            else if (p.notes.includes('[BAR]') || p.notes.includes('Circuit: BAR')) detectedCircuit = 'BAR'
          }

          const rawQty = Number(p.quantite_ucd ?? p.qtyOrderedUcd ?? p.quantity ?? p.quantite) || 1
          const rawUnit = p.unit || p.ucd || p.unite_ucd || p.ucdUnit || 'UCD'

          return {
            id: p.id,
            reference: p.order_number || p.reference || `BC-${p.id.slice(0, 6)}`,
            date: p.created_at || new Date().toISOString(),
            supplierId: p.supplier_id || p.fournisseur_id,
            supplierName: p.supplier_name || p.fournisseur_nom || 'Fournisseur',
            productId: p.product_id || '',
            productName: p.product_name || p.article || 'Marchandise',
            ucdUnit: rawUnit,
            qtyOrderedUcd: rawQty,
            quantite_ucd: rawQty,
            unitPriceUcd: Number(p.unit_price || p.prix_unitaire) || 0,
            totalTtc: Number(p.total_amount || p.total_ttc) || 0,
            status: (p.status?.toUpperCase() as any) || (p.statut === 'Réceptionné' ? 'RECEPTIONNE' : 'COMMANDE'),
            circuit: detectedCircuit,
            signatures: {
              magasinier: p.created_by_name || p.demandeur_nom || 'Magasinier',
              gerant: p.validated_by_name || ''
            },
            items: p.items || undefined
          }
        })
        setPurchaseOrders(mappedPo)
      }
    } catch (err: any) {
      toast.error('Erreur chargement fournisseurs', err.message)
      setSuppliers([])
      setPurchaseOrders([])
    } finally {
      setLoading(false)
    }
  }, [company?.id, toast])

  useEffect(() => {
    loadData()
  }, [loadData])

  // ─── Actions sur les Bons de Commande (Cycle d'achat conforme Règle 20) ──────

  const handleCreatePoSuccess = async (newPo: PurchaseOrder) => {
    setPurchaseOrders([newPo, ...purchaseOrders])
    toast.success('Bon de Commande créé', `Réf: ${newPo.reference} (Statut: Brouillon)`)

    if (company?.id) {
      await logAuditEvent({
        companyId: company.id,
        userId: user?.id,
        userName: user?.name,
        userRole: user?.role,
        sector: user?.sector,
        module: 'FOURNISSEURS',
        action: 'CREATION_BON_COMMANDE',
        entityName: 'Bons de Commande',
        entityId: newPo.reference,
        description: `Création du Bon de Commande ${newPo.reference} pour ${newPo.supplierName} (Montant: ${fmt(newPo.totalTtc)})`,
        details: { reference: newPo.reference, supplierName: newPo.supplierName, totalTtc: newPo.totalTtc }
      })
    }
  }

  // Soumettre pour validation (Brouillon -> À valider)
  const handleSubmitToValidate = async (poId: string) => {
    const po = purchaseOrders.find((p) => p.id === poId)
    setPurchaseOrders((prev) =>
      prev.map((p) => (p.id === poId ? { ...p, status: 'A_VALIDER' as const } : p))
    )
    toast.success('BC Soumis pour visa', 'Le Gérant doit maintenant valider la commande.')

    try {
      await supabaseTenant('purchase_orders').update({ status: 'A_VALIDER', updated_at: new Date().toISOString() }).eq('id', poId)
      await supabaseTenant('bons_commande').update({ status: 'A_VALIDER', statut: 'A_VALIDER', updated_at: new Date().toISOString() }).eq('id', poId)
    } catch (updErr) {
      console.warn('[FournisseursPage] Notice update BC A_VALIDER:', updErr)
    }

    if (company?.id && po) {
      await logAuditEvent({
        companyId: company.id,
        userId: user?.id,
        userName: user?.name,
        userRole: user?.role,
        sector: user?.sector,
        module: 'FOURNISSEURS',
        action: 'SOUMISSION_BON_COMMANDE',
        entityName: 'Bons de Commande',
        entityId: po.reference,
        description: `Soumission du BC ${po.reference} (${po.supplierName}) pour validation gérance`,
        details: { poId, reference: po.reference }
      })
    }
  }

  // Validation par le Gérant (À valider -> Validé)
  const handleValidatePo = async (poId: string) => {
    const po = purchaseOrders.find((p) => p.id === poId)
    setPurchaseOrders((prev) =>
      prev.map((p) =>
        p.id === poId
          ? { ...p, status: 'VALIDE' as const, signatures: { ...p.signatures, gerant: user?.name || 'Direction Générale' } }
          : p
      )
    )
    toast.success('Bon de Commande Validé', 'Le bon peut maintenant être envoyé au fournisseur.')

    try {
      await supabaseTenant('purchase_orders').update({ status: 'VALIDE', updated_at: new Date().toISOString() }).eq('id', poId)
      await supabaseTenant('bons_commande').update({ status: 'VALIDE', statut: 'VALIDE', updated_at: new Date().toISOString() }).eq('id', poId)
    } catch (updErr) {
      console.warn('[FournisseursPage] Notice update BC VALIDE:', updErr)
    }

    if (company?.id && po) {
      await logAuditEvent({
        companyId: company.id,
        userId: user?.id,
        userName: user?.name,
        userRole: user?.role,
        sector: user?.sector,
        module: 'FOURNISSEURS',
        action: 'VALIDATION_BON_COMMANDE',
        entityName: 'Bons de Commande',
        entityId: po.reference,
        description: `Validation officielle du BC ${po.reference} par la Direction`,
        details: { poId, reference: po.reference }
      })
    }
  }

  // Rejet par le Gérant (À valider -> Rejeté)
  const handleRejectPo = async (poId: string) => {
    const po = purchaseOrders.find((p) => p.id === poId)
    setPurchaseOrders((prev) =>
      prev.map((p) => (p.id === poId ? { ...p, status: 'REJETE' as const } : p))
    )
    toast.error('Bon de Commande Rejeté', 'La commande a été refusée.')

    try {
      await supabaseTenant('purchase_orders').update({ status: 'REJETE', updated_at: new Date().toISOString() }).eq('id', poId)
      await supabaseTenant('bons_commande').update({ status: 'REJETE', statut: 'REJETE', updated_at: new Date().toISOString() }).eq('id', poId)
    } catch (updErr) {
      console.warn('[FournisseursPage] Notice update BC REJETE:', updErr)
    }

    if (company?.id && po) {
      await logAuditEvent({
        companyId: company.id,
        userId: user?.id,
        userName: user?.name,
        userRole: user?.role,
        sector: user?.sector,
        module: 'FOURNISSEURS',
        action: 'REJET_BON_COMMANDE',
        entityName: 'Bons de Commande',
        entityId: po.reference,
        description: `Rejet du BC ${po.reference} (${po.supplierName})`,
        details: { poId, reference: po.reference }
      })
    }
  }

  // Marquer Commandé au fournisseur (Validé -> Commandé)
  const handleMarkOrdered = async (poId: string) => {
    const po = purchaseOrders.find((p) => p.id === poId)
    setPurchaseOrders((prev) =>
      prev.map((p) => (p.id === poId ? { ...p, status: 'COMMANDE' as const } : p))
    )
    toast.success('Commande transmise', 'En attente de livraison par le fournisseur.')

    try {
      await supabaseTenant('purchase_orders').update({ status: 'COMMANDE', updated_at: new Date().toISOString() }).eq('id', poId)
      await supabaseTenant('bons_commande').update({ status: 'COMMANDE', statut: 'COMMANDE', updated_at: new Date().toISOString() }).eq('id', poId)
    } catch (updErr) {
      console.warn('[FournisseursPage] Notice update BC COMMANDE:', updErr)
    }

    if (company?.id && po) {
      await logAuditEvent({
        companyId: company.id,
        userId: user?.id,
        userName: user?.name,
        userRole: user?.role,
        sector: user?.sector,
        module: 'FOURNISSEURS',
        action: 'COMMANDE_FOURNISSEUR_TRANSMISE',
        entityName: 'Bons de Commande',
        entityId: po.reference,
        description: `BC ${po.reference} transmis au fournisseur ${po.supplierName}`,
        details: { poId, reference: po.reference }
      })
    }
  }

  // Déclencher Réception BL (Commandé -> Réceptionné)
  const handleOpenReceiveModal = (po: PurchaseOrder) => {
    setSelectedPoForReceive(po)
    setShowReceiveModal(true)
  }

  const handleReceiveBlSuccess = async (data: any) => {
    try {
      const itemsToReceive: any[] = (data.items && Array.isArray(data.items) && data.items.length > 0)
        ? data.items
        : [{
            productId: data.productId,
            productName: data.productName,
            ucdUnit: selectedPoForReceive?.ucdUnit || 'UCD',
            qtyOrdered: data.qtyOrdered,
            receivedQty: data.receivedQty,
            ecart: data.ecart
          }]

      let totalItemsUpdated = 0
      let totalQtyReceived = 0

      // 1. Appliquer Règle B.1 : Pour chaque article reçu, créditer le Stock Magasin (UCD)
      for (const item of itemsToReceive) {
        const itemQty = Number(item.receivedQty) || 0
        if (item.productId && itemQty > 0) {
          const { data: prodData } = await supabase
            .from('products')
            .select('*')
            .eq('id', item.productId)
            .maybeSingle()

          if (prodData) {
            const currentStock = Number(prodData.stock_magasin ?? prodData.sector_meta?.stock_magasin ?? 0)
            const newStock = Math.round((currentStock + itemQty) * 1000) / 1000
            const updatedMeta = {
              ...(prodData.sector_meta || {}),
              stock_magasin: newStock
            }

            let updRes = await supabase
              .from('products')
              .update({ stock_magasin: newStock, sector_meta: updatedMeta })
              .eq('id', item.productId)

            if (updRes.error && updRes.error.code === 'PGRST204') {
              await supabase
                .from('products')
                .update({ sector_meta: updatedMeta })
                .eq('id', item.productId)
            }
            totalItemsUpdated++
            totalQtyReceived += itemQty

            // Règle B.1: Seule la quantité reçue entre au Stock Magasin (UCD) -> INSERT INTO stocks_magazin
            try {
              await supabase.from('stocks_magazin').insert({
                company_id: company?.id,
                produit: item.productName || prodData.name,
                produit_id: item.productId,
                quantite: itemQty,
                stock_ucd: itemQty,
                unite: item.ucdUnit || prodData.ucd || 'UCD',
                ucd: item.ucdUnit || prodData.ucd || 'UCD',
                reference_bl: data.blRef,
                notes: data.notes
              })
            } catch (errSm) {
              console.warn('[stocks_magazin] insert notice:', errSm)
            }

            try {
              await supabase.from('stock_magasin').upsert({
                produit_id: item.productId,
                stock_ucd: itemQty,
                ucd: item.ucdUnit || prodData.ucd || 'UCD'
              }, { onConflict: 'produit_id' })
            } catch (errSm2) {
              console.warn('[stock_magasin] upsert notice:', errSm2)
            }
          }
        }
      }

      // 2. Mettre à jour le statut du BC -> Réceptionné (en DB et en state React)
      const targetBcRef = selectedPoForReceive?.reference || data.poId || 'BC-2026'
      try {
        await supabase.from('bons_commande').update({
          statut: 'Réceptionné',
          updated_at: new Date().toISOString()
        }).or(`reference.eq.${targetBcRef},id.eq.${data.poId}`)

        await supabase.from('purchase_orders').update({
          status: 'RECEPTIONNE'
        }).or(`order_number.eq.${targetBcRef},id.eq.${data.poId}`)

        for (const item of itemsToReceive) {
          await supabase.from('bons_commande_lignes').update({
            quantite_recue: Number(item.receivedQty) || 0,
            qte_recue: Number(item.receivedQty) || 0
          }).or(`bc_id.eq.${targetBcRef},bc_id.eq.${data.poId}`)
        }
      } catch (errUpdBc) {
        console.warn('[FournisseursPage] update BC status notice:', errUpdBc)
      }

      setPurchaseOrders((prev) =>
        prev.map((p) => (p.id === data.poId || p.reference === targetBcRef ? { ...p, status: 'RECEPTIONNE' as const } : p))
      )

      // 3. Enregistrer l'enregistrement de réception BL
      const newRec: ReceptionRecord = {
        id: `bl-${Date.now()}`,
        bcReference: selectedPoForReceive?.reference || 'BC-2026',
        blRef: data.blRef,
        date: new Date().toISOString(),
        supplierName: data.supplierName || 'Fournisseur',
        productName: data.productName || 'Marchandise',
        qtyOrdered: data.qtyOrdered,
        qtyReceived: data.receivedQty,
        ecart: data.ecart,
        status: data.conform ? 'CONFORME' : 'NON_CONFORME',
        notes: data.notes,
        items: itemsToReceive
      }

      setReceptions([newRec, ...receptions])
      setShowReceiveModal(false)
      setSelectedPoForReceive(null)

      // 4. Traçabilité Audit Règle B.1
      if (company?.id) {
        await logAuditEvent({
          companyId: company.id,
          userId: user?.id,
          userName: user?.name,
          userRole: user?.role,
          sector: user?.sector,
          module: 'FOURNISSEURS',
          action: 'RECEPTION_BL',
          entityName: 'Bons de Réception (BL)',
          entityId: data.blRef,
          description: `Réception BL ${data.blRef} pour BC ${newRec.bcReference} (${totalItemsUpdated} article(s) entrés en stock magasin, total ${totalQtyReceived} UCD)`,
          details: {
            blRef: data.blRef,
            bcReference: newRec.bcReference,
            supplierName: data.supplierName,
            items: itemsToReceive,
            totalQtyReceived,
            conform: data.conform
          }
        })
      }

      toast.success(
        'Réception Marchandise Confirmée (Règle B.1)',
        `Le Stock Magasin a été crédité pour ${totalItemsUpdated} article(s) (${totalQtyReceived} UCD au total).`
      )
    } catch (err: any) {
      toast.error('Erreur réception', err.message)
    }
  }

  // Callback après création d'un fournisseur via la modale
  const handleSupplierCreated = (createdSup: any) => {
    const mapped: Supplier = {
      id: createdSup.id,
      company_id: createdSup.company_id,
      code: createdSup.code,
      company_name: createdSup.company_name || createdSup.name,
      name: createdSup.company_name || createdSup.name,
      contact_person: createdSup.contact_person || '',
      ifu_number: createdSup.ifu_number || '',
      phone: createdSup.phone || '',
      email: createdSup.email || '',
      address: createdSup.address || '',
      city: createdSup.city || 'Cotonou',
      country: createdSup.country || 'Bénin',
      current_payable: Number(createdSup.current_payable || 0),
      current_debt: Number(createdSup.current_payable || 0),
      payment_terms_days: Number(createdSup.payment_terms_days || 30),
      is_active: createdSup.is_active ?? true,
      created_at: createdSup.created_at,
      updated_at: createdSup.updated_at
    }
    setSuppliers((prev) => [mapped, ...prev.filter(s => s.id !== mapped.id)])
    setActiveTab('fournisseurs')
  }

  const [isProcessingDebt, setIsProcessingDebt] = useState(false)

  // Règlement dette fournisseur avec débit strict du coffre-fort
  const handleProcessPayment = async () => {
    if (!selectedSupplierForPay || paymentAmount <= 0 || isProcessingPayment) return
    setIsProcessingPayment(true)

    try {
      // 1. Vérification et débit strict du coffre-fort selon le mode choisi
      const debitRes = await debitCoffreFort(
        companyId,
        currentSectorSlug,
        paymentMode,
        paymentAmount,
        `Règlement dette fournisseur : ${selectedSupplierForPay.company_name || selectedSupplierForPay.name}`
      )

      if (!debitRes.success) {
        toast.error('Solde insuffisant', debitRes.error || 'Solde disponible insuffisant dans le coffre-fort ou la caisse.')
        return
      }

      // 2. Mise à jour de la dette fournisseur dans suppliers
      const currentDebt = Number(selectedSupplierForPay.current_payable ?? selectedSupplierForPay.current_debt ?? 0)
      const updatedDebt = Math.max(0, currentDebt - paymentAmount)
      await supabaseTenant('suppliers')
        .update({ current_payable: updatedDebt, updated_at: new Date().toISOString() })
        .eq('id', selectedSupplierForPay.id)

      // 3. Mise à jour ou insertion dans dettes_fournisseurs et dette_paiements
      try {
        const { data: exDette } = await supabase
          .from('dettes_fournisseurs')
          .select('*')
          .eq('company_id', companyId)
          .eq('fournisseur_id', selectedSupplierForPay.id)
          .gt('reste_a_payer', 0)
          .order('created_at', { ascending: true })
          .limit(1)
          .maybeSingle()

        let detteId = exDette?.id
        if (exDette) {
          const newPaid = (Number(exDette.montant_paye) || 0) + paymentAmount
          const newRemain = Math.max(0, (Number(exDette.reste_a_payer) || 0) - paymentAmount)
          await supabase.from('dettes_fournisseurs').update({
            montant_paye: newPaid,
            reste_a_payer: newRemain,
            statut: newRemain === 0 ? 'solde' : 'en_cours'
          }).eq('id', exDette.id)
        }

        await supabase.from('dette_paiements').insert({
          company_id: companyId,
          sector_slug: currentSectorSlug,
          dette_id: detteId || null,
          montant: paymentAmount,
          mode: paymentMode,
          reference: `PAY-${Date.now()}`,
          payee_par: user?.full_name || user?.name || 'Comptable'
        })
      } catch (dpErr) {
        console.warn('Avertissement mise à jour dettes_fournisseurs / dette_paiements:', dpErr)
      }

      // Si payé en espèces ou MoMo, enregistrer la sortie de caisse du secteur
      if (['especes', 'momo'].includes(paymentMode) && companyId) {
        try {
          await enregistrerMouvementCaisse({
            company_id: companyId,
            sector_slug: currentSectorSlug,
            type: 'paiement_fournisseur',
            sens: 'sortie',
            montant_especes: paymentMode === 'especes' ? paymentAmount : 0,
            montant_momo: paymentMode === 'momo' ? paymentAmount : 0,
            source_module: 'fournisseurs_achats',
            source_id: selectedSupplierForPay.id,
            motif: `Paiement dette fournisseur: ${selectedSupplierForPay.company_name || selectedSupplierForPay.name}`,
            user_name: user?.full_name || user?.name || 'Comptable',
            user_id: user?.id
          })
        } catch (e) {}
      }

      // Comptabilisation automatique SYSCOHADA Paiement Fournisseur (JC / JB)
      if (companyId) {
        try {
          await comptabiliserAchatAuto({
            companyId,
            sectorSlug: currentSectorSlug,
            purchaseId: `PAY-${Date.now()}`,
            orderNumber: `REG-${selectedSupplierForPay.code || selectedSupplierForPay.id.slice(0, 6)}`,
            orderDate: new Date().toISOString().slice(0, 10),
            totalTtc: paymentAmount,
            supplierName: selectedSupplierForPay.company_name || selectedSupplierForPay.name,
            supplierId: selectedSupplierForPay.id,
            isPaid: true,
            paymentMethod: paymentMode,
            paidAmount: paymentAmount,
            createdById: user?.id || null
          })
        } catch (comptaPayErr) {
          console.warn('[compta_auto] Erreur comptabilisation paiement fournisseur:', comptaPayErr)
        }
      }

      setSuppliers((prev) =>
        prev.map((s) => (s.id === selectedSupplierForPay.id ? { ...s, current_payable: updatedDebt, current_debt: updatedDebt } : s))
      )

      if (company?.id) {
        await logAuditEvent({
          companyId: company.id,
          userId: user?.id,
          userName: user?.name,
          userRole: user?.role,
          sector: user?.sector,
          module: 'FOURNISSEURS',
          action: 'REGLEMENT_DETTE_FOURNISSEUR',
          entityName: 'Fournisseurs',
          entityId: selectedSupplierForPay.id,
          description: `Règlement de ${fmt(paymentAmount)} en ${paymentMode} au fournisseur ${selectedSupplierForPay.company_name || selectedSupplierForPay.name}. Coffre-fort débité.`,
          details: {
            supplierId: selectedSupplierForPay.id,
            supplierName: selectedSupplierForPay.company_name || selectedSupplierForPay.name,
            amount: paymentAmount,
            mode: paymentMode,
            remainingDebt: updatedDebt
          }
        })
      }

      setShowPaymentModal(false)
      toast.success(
        'Règlement effectué',
        `${fmt(paymentAmount)} payés à ${selectedSupplierForPay.company_name || selectedSupplierForPay.name} (Coffre débité).`
      )
    } catch (err: any) {
      toast.error('Erreur règlement', err.message)
    } finally {
      setIsProcessingPayment(false)
    }
  }

  // Déclaration d'une nouvelle dette fournisseur
  const handleCreateNewDebt = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newDebtSupplierId || newDebtAmount <= 0 || isProcessingDebt) return
    setIsProcessingDebt(true)

    try {
      const targetSup = suppliers.find(s => s.id === newDebtSupplierId)
      if (!targetSup) return

      const currentDebt = Number(targetSup.current_payable || targetSup.current_debt || 0)
      const updatedDebt = currentDebt + newDebtAmount

      await supabaseTenant('suppliers')
        .update({ current_payable: updatedDebt, updated_at: new Date().toISOString() })
        .eq('id', targetSup.id)

      try {
        await supabase.from('dettes_fournisseurs').insert({
          company_id: companyId,
          sector_slug: currentSectorSlug,
          fournisseur_id: targetSup.id,
          reference_facture: newDebtRef.trim() || `DETTE-${Date.now()}`,
          montant_ttc_du: newDebtAmount,
          montant_paye: 0,
          reste_a_payer: newDebtAmount,
          date_echeance: newDebtDueDate || null
        })
      } catch (dfErr) {
        console.warn('Avertissement insertion dettes_fournisseurs:', dfErr)
      }

      // Comptabilisation automatique SYSCOHADA Engagement Facture Fournisseur (JA)
      if (companyId) {
        try {
          const debtRefStr = newDebtRef.trim() || `DETTE-${Date.now()}`
          await comptabiliserAchatAuto({
            companyId,
            sectorSlug: currentSectorSlug,
            purchaseId: debtRefStr,
            orderNumber: debtRefStr,
            orderDate: new Date().toISOString().slice(0, 10),
            totalTtc: newDebtAmount,
            supplierName: targetSup.company_name || targetSup.name,
            supplierId: targetSup.id,
            isPaid: false,
            createdById: user?.id || null
          })
        } catch (comptaJaErr) {
          console.warn('[compta_auto] Erreur engagement achat:', comptaJaErr)
        }
      }

      setSuppliers(prev => prev.map(s => s.id === targetSup.id ? { ...s, current_payable: updatedDebt, current_debt: updatedDebt } : s))
      setShowNewDebtModal(false)
      setNewDebtSupplierId('')
      setNewDebtRef('')
      setNewDebtAmount(0)
      setNewDebtDueDate('')
      toast.success('Dette enregistrée', `Dette de ${fmt(newDebtAmount)} ajoutée pour ${targetSup.company_name || targetSup.name}.`)
    } catch (err: any) {
      toast.error('Erreur enregistrement dette', err.message)
    } finally {
      setIsProcessingDebt(false)
    }
  }

  // Filtrages multi-critères
  const filteredSuppliers = suppliers.filter(
    (s) =>
      !search ||
      (s.company_name && s.company_name.toLowerCase().includes(search.toLowerCase())) ||
      (s.name && s.name.toLowerCase().includes(search.toLowerCase())) ||
      (s.code && s.code.toLowerCase().includes(search.toLowerCase())) ||
      (s.phone && s.phone.toLowerCase().includes(search.toLowerCase())) ||
      (s.ifu_number && s.ifu_number.includes(search)) ||
      (s.contact_person && s.contact_person.toLowerCase().includes(search.toLowerCase())) ||
      (s.city && s.city.toLowerCase().includes(search.toLowerCase()))
  )

  // Filtrage des Bons de Commande et Réceptions par Circuit (BAR vs CUISINE)
  const displayedPurchaseOrders = useMemo(() => {
    if (!isRestaurant) return purchaseOrders
    return purchaseOrders.filter(po => {
      if (!po.circuit) return true // BC commun ou hérité
      return po.circuit === circuitFournisseur
    })
  }, [purchaseOrders, isRestaurant, circuitFournisseur])

  const displayedReceptions = useMemo(() => {
    if (!isRestaurant) return receptions
    return receptions.filter(r => {
      if (!r.circuit) return true
      return r.circuit === circuitFournisseur
    })
  }, [receptions, isRestaurant, circuitFournisseur])

  const totalSupplierDebt = suppliers.reduce((sum, s) => sum + (s.current_payable || s.current_debt || 0), 0)

  return (
    <div className="space-y-4">
      {/* ── Sélecteur de Circuit CHR Obligatoire : [ BAR ] et [ CUISINE ] ── */}
      {isRestaurant && (
        <div className="bg-gradient-to-r from-slate-900 via-rose-950 to-slate-900 p-4 rounded-3xl shadow-lg border border-rose-900/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-white">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-2xl bg-rose-500/20 text-rose-400 border border-rose-500/30 flex items-center justify-center font-bold">
              📦
            </span>
            <div>
              <h3 className="font-black text-sm text-white flex items-center gap-2">
                Achats & Commandes Fournisseurs CHR
                <span className="bg-rose-500 text-white text-[10px] font-black px-2 py-0.5 rounded-full font-mono uppercase">
                  Secteur {circuitFournisseur}
                </span>
              </h3>
              <p className="text-xs text-slate-300">
                {circuitFournisseur === 'BAR'
                  ? 'Gestion des achats de boissons, fûts et consommables Bar — Entrée directe au Stock Boisson Bar'
                  : 'Gestion des approvisionnements en viandes, légumes, épices et matières premières Cuisine — Entrée au Stock Cuisine'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 bg-slate-950/60 p-1.5 rounded-2xl border border-slate-800">
            <button
              onClick={() => setCircuitFournisseur('BAR')}
              className={clsx(
                'px-5 py-2 rounded-xl text-xs font-black transition flex items-center gap-2 shadow-sm',
                circuitFournisseur === 'BAR'
                  ? 'bg-rose-600 text-white shadow-rose-600/30'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800'
              )}
            >
              <span>🍺</span> Achats BAR
            </button>
            <button
              onClick={() => setCircuitFournisseur('CUISINE')}
              className={clsx(
                'px-5 py-2 rounded-xl text-xs font-black transition flex items-center gap-2 shadow-sm',
                circuitFournisseur === 'CUISINE'
                  ? 'bg-rose-600 text-white shadow-rose-600/30'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800'
              )}
            >
              <span>🥩</span> Achats CUISINE
            </button>
          </div>
        </div>
      )}

      {/* ── En-tête & Onglets ───────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Truck className="w-5 h-5 text-indigo-600" />
            Achats & Fournisseurs
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Bons de Commande (Brouillon → Validé → Commandé → Réceptionné) & Règle B.1 Entrée Stock Magasin
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Bouton Clairement Visible : + Nouveau Fournisseur */}
          <button
            onClick={() => setShowNewSupplierModal(true)}
            className="px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm shadow-emerald-600/20 active:scale-95"
            title="Créer et enregistrer un fournisseur avec la structure réelle Supabase"
          >
            <Plus className="w-4 h-4 stroke-[3]" />
            <span>+ Nouveau Fournisseur</span>
          </button>

          <button
            onClick={() => setActiveTab('bc')}
            className={clsx(
              'px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5',
              activeTab === 'bc'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            )}
          >
            <FileText className="w-4 h-4" /> Bons de Commande ({purchaseOrders.length})
          </button>
          <button
            onClick={() => setActiveTab('reception')}
            className={clsx(
              'px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5',
              activeTab === 'reception'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            )}
          >
            <PackageCheck className="w-4 h-4" /> Réceptions BL ({receptions.length})
          </button>
          <button
            onClick={() => setActiveTab('fournisseurs')}
            className={clsx(
              'px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5',
              activeTab === 'fournisseurs'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            )}
          >
            <Truck className="w-4 h-4" /> Fournisseurs ({suppliers.length})
          </button>

          <button
            onClick={loadData}
            className="p-2 border border-slate-200 text-slate-500 rounded-xl hover:bg-slate-50"
            title="Actualiser"
          >
            <RefreshCw className={clsx('w-3.5 h-3.5', loading && 'animate-spin')} />
          </button>
        </div>
      </div>

      {/* ── KPIs Dettes & Achats ──────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-rose-700 uppercase tracking-wider block mb-0.5">
              Dettes Fournisseurs Dues
            </span>
            <p className="text-xl font-black text-rose-600 font-mono">{fmt(totalSupplierDebt)}</p>
            <div className="flex items-center gap-1.5 mt-2">
              <button
                type="button"
                onClick={() => setShowNewDebtModal(true)}
                className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-[11px] rounded-lg border border-rose-200 transition"
              >
                + Nouvelle Dette
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('fournisseurs')}
                className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px] rounded-lg transition"
              >
                Payer
              </button>
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-rose-50 flex items-center justify-center text-rose-600">
            <DollarSign className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-indigo-700 uppercase tracking-wider block mb-0.5">
              Commandes en Cours
            </span>
            <p className="text-xl font-black text-indigo-900 font-mono">
              {purchaseOrders.filter((p) => p.status === 'COMMANDE' || p.status === 'VALIDE').length}
            </p>
            <span className="text-[10px] text-slate-400">En attente de livraison</span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-indigo-50 flex items-center justify-center text-indigo-600">
            <Clock className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider block mb-0.5">
              Réceptions Conformes
            </span>
            <p className="text-xl font-black text-emerald-800 font-mono">{receptions.length}</p>
            <span className="text-[10px] text-slate-400">Bons de livraison réceptionnés</span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 flex items-center justify-center text-emerald-600">
            <CheckCircle className="w-5 h-5" />
          </div>
        </div>
      </div>

      {activeTab === 'bc' && (
        /* ── TAB 1 : BONS DE COMMANDE (CYCLE COMPLET) ────────────────────────── */
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-sm text-slate-900">Bons de Commande Fournisseurs (BC)</h3>
              <p className="text-xs text-slate-500">Cycle d'approbation : Brouillon → À valider → Validé → Rejeté → Commandé → Réceptionné</p>
            </div>
            <button
              onClick={() => setShowPoModal(true)}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-sm"
            >
              <Plus className="w-4 h-4" /> Créer un Bon de Commande
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                <tr>
                  <th className="p-3">Réf BC</th>
                  <th className="p-3">Date</th>
                  <th className="p-3">Fournisseur</th>
                  <th className="p-3">Article Commandé (UCD)</th>
                  <th className="p-3 text-right">Total TTC</th>
                  <th className="p-3 text-center">Statut</th>
                  <th className="p-3 text-center">Actions selon Statut</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {displayedPurchaseOrders.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-slate-400 font-sans">
                      Aucun bon de commande trouvé pour ce secteur. Cliquez sur "+ Créer un Bon de Commande".
                    </td>
                  </tr>
                ) : (
                  displayedPurchaseOrders.map((po) => (
                    <tr key={po.id} className="hover:bg-slate-50/80 transition font-sans">
                      <td className="p-3 font-mono font-bold text-indigo-900">{po.reference}</td>
                      <td className="p-3 text-slate-500 font-mono">
                        {new Date(po.date).toLocaleDateString('fr-BJ')}
                      </td>
                      <td className="p-3 font-semibold text-slate-800">{po.supplierName}</td>
                      <td className="p-3">
                        {po.items && po.items.length > 1 ? (
                          <div>
                            <span className="font-semibold text-slate-900">{po.items.length} articles commandés</span>
                            <div className="text-[11px] text-slate-500 font-mono mt-0.5 space-y-0.5 max-h-16 overflow-y-auto">
                              {po.items.map((it, idx) => (
                                <div key={idx}>• {it.productName || it.nom_produit || it.article} ({it.quantite_ucd ?? it.qtyOrderedUcd ?? it.quantite ?? it.qty} {it.ucdUnit || it.unite_ucd || it.ucd || 'UCD'})</div>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <div>
                            <span className="font-semibold text-slate-900">{po.productName}</span>
                            <span className="text-slate-500 font-mono text-[11px] block">
                              Qté : {po.quantite_ucd ?? po.qtyOrderedUcd ?? po.quantite ?? 1} {po.ucdUnit || po.unite_ucd || po.ucd || 'UCD'} @ {fmt(po.unitPriceUcd)}
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="p-3 text-right font-black font-mono text-slate-900">{fmt(po.totalTtc)}</td>
                      <td className="p-3 text-center">
                        <span className={clsx(
                          'px-2.5 py-0.5 rounded-full text-[10px] font-bold',
                          po.status === 'BROUILLON' ? 'bg-slate-100 text-slate-700' :
                          po.status === 'A_VALIDER' ? 'bg-amber-100 text-amber-800' :
                          po.status === 'VALIDE' ? 'bg-blue-100 text-blue-800' :
                          po.status === 'REJETE' ? 'bg-rose-100 text-rose-800' :
                          po.status === 'COMMANDE' ? 'bg-purple-100 text-purple-800' :
                          'bg-emerald-100 text-emerald-800'
                        )}>
                          {po.status === 'BROUILLON' ? 'Brouillon' :
                           po.status === 'A_VALIDER' ? 'À valider' :
                           po.status === 'VALIDE' ? 'Validé' :
                           po.status === 'REJETE' ? 'Rejeté' :
                           po.status === 'COMMANDE' ? 'Commandé' :
                           'Réceptionné'}
                        </span>
                      </td>
                      <td className="p-3 text-center">
                        <div className="flex items-center justify-center gap-1.5 flex-wrap">
                          {/* Actions selon statut (Règle 20) */}
                          <button
                            onClick={() => setPrintedPo(po)}
                            title="Imprimer le BC"
                            className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>

                          {po.status === 'BROUILLON' && (
                            <button
                              onClick={() => handleSubmitToValidate(po.id)}
                              title="Soumettre pour validation"
                              className="px-2 py-1 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-[10px] font-bold flex items-center gap-1"
                            >
                              <Send className="w-3 h-3" /> Soumettre
                            </button>
                          )}

                          {po.status === 'A_VALIDER' && (
                            <>
                              <button
                                onClick={() => handleValidatePo(po.id)}
                                title="Valider le BC"
                                className="px-2 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[10px] font-bold flex items-center gap-1"
                              >
                                <Check className="w-3 h-3" /> Valider
                              </button>
                              <button
                                onClick={() => handleRejectPo(po.id)}
                                title="Rejeter le BC"
                                className="px-2 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-[10px] font-bold flex items-center gap-1"
                              >
                                <Ban className="w-3 h-3" /> Rejeter
                              </button>
                            </>
                          )}

                          {po.status === 'VALIDE' && (
                            <button
                              onClick={() => handleMarkOrdered(po.id)}
                              title="Marquer comme commandé"
                              className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[10px] font-bold flex items-center gap-1"
                            >
                              Commander
                            </button>
                          )}

                          {po.status === 'COMMANDE' && (
                            <button
                              onClick={() => handleOpenReceiveModal(po)}
                              title="Réceptionner le BL"
                              className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[10px] font-bold flex items-center gap-1 shadow-sm"
                            >
                              <PackageCheck className="w-3.5 h-3.5" /> Réceptionner
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'reception' && (
        /* ── TAB 2 : RÉCEPTIONS MARCHANDISES & BONS DE LIVRAISON (RÈGLE B.1) ──── */
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-4">
          <div>
            <h3 className="font-bold text-sm text-slate-900">Journal des Réceptions Fournisseurs (BL)</h3>
            <p className="text-xs text-slate-500">Règle B.1 : Seule la quantité réellement réceptionnée est ajoutée au Stock Magasin.</p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                <tr>
                  <th className="p-3">N° BL Fournisseur</th>
                  <th className="p-3">BC Origine</th>
                  <th className="p-3">Date</th>
                  <th className="p-3">Fournisseur</th>
                  <th className="p-3">Article</th>
                  <th className="p-3 text-center">Qté Commandée</th>
                  <th className="p-3 text-center bg-emerald-50/70 text-emerald-900">Qté Reçue (Magasin)</th>
                  <th className="p-3 text-center">Écart</th>
                  <th className="p-3 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {displayedReceptions.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="p-8 text-center text-slate-400 font-sans">
                      Aucune réception de marchandise enregistrée pour ce secteur.
                    </td>
                  </tr>
                ) : (
                  displayedReceptions.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/80 transition font-sans">
                      <td className="p-3 font-mono font-bold text-slate-900">{r.blRef}</td>
                      <td className="p-3 font-mono text-indigo-700">{r.bcReference}</td>
                      <td className="p-3 text-slate-500 font-mono">
                        {new Date(r.date).toLocaleDateString('fr-BJ')}
                      </td>
                      <td className="p-3 font-semibold text-slate-800">{r.supplierName}</td>
                      <td className="p-3">
                        {r.items && r.items.length > 1 ? (
                          <div>
                            <span className="font-semibold text-slate-900">{r.items.length} articles reçus</span>
                            <div className="text-[11px] text-slate-500 font-mono mt-0.5 space-y-0.5 max-h-16 overflow-y-auto">
                              {r.items.map((it, idx) => (
                                <div key={idx}>• {it.productName} ({it.receivedQty}/{it.qtyOrdered} {it.ucdUnit})</div>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <span className="font-medium text-slate-800">{r.productName}</span>
                        )}
                      </td>
                      <td className="p-3 text-center font-mono font-bold text-slate-600">{r.qtyOrdered}</td>
                      <td className="p-3 text-center font-mono font-black text-emerald-700 bg-emerald-50/30">
                        {r.qtyReceived}
                      </td>
                      <td className="p-3 text-center font-mono font-bold">
                        <span className={clsx(
                          'px-2 py-0.5 rounded-full text-[10px]',
                          r.ecart === 0 ? 'bg-slate-100 text-slate-600' : 'bg-amber-100 text-amber-800'
                        )}>
                          {r.ecart > 0 ? `+${r.ecart}` : r.ecart}
                        </span>
                      </td>
                      <td className="p-3 text-center">
                        <button
                          onClick={() => setPrintedBl(r)}
                          className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold flex items-center gap-1 mx-auto"
                        >
                          <Printer className="w-3.5 h-3.5" /> Imprimer BL
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'fournisseurs' && (
        /* ── TAB 3 : RÉPERTOIRE FOURNISSEURS & CRÉANCES ───────────────────────── */
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <Truck className="w-4 h-4 text-indigo-600" />
                Répertoire des Fournisseurs ({suppliers.length})
              </h3>
              <p className="text-xs text-slate-500">
                Gestion des coordonnées, numéro IFU, délais de paiement et suivi des dettes
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Rechercher nom, code, IFU, tél..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <button
                onClick={() => setShowNewSupplierModal(true)}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-sm whitespace-nowrap active:scale-95"
              >
                <Plus className="w-4 h-4 stroke-[3]" />
                <span>+ Nouveau Fournisseur</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                <tr>
                  <th className="p-3">Code & Statut</th>
                  <th className="p-3">Raison Sociale / Fournisseur</th>
                  <th className="p-3">Numéro IFU</th>
                  <th className="p-3">Contact Direct</th>
                  <th className="p-3">Ville & Localisation</th>
                  <th className="p-3 text-center">Délai Règlement</th>
                  <th className="p-3 text-right">Dette Due (FCFA)</th>
                  <th className="p-3 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {filteredSuppliers.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-8 text-center text-slate-400 font-sans">
                      <div className="flex flex-col items-center justify-center gap-2 py-4">
                        <Truck className="w-10 h-10 text-slate-300 stroke-1" />
                        <p className="font-semibold text-slate-600">Aucun fournisseur trouvé</p>
                        <p className="text-xs text-slate-400">
                          {search
                            ? 'Aucun résultat ne correspond à vos filtres.'
                            : 'Enregistrez votre premier fournisseur pour passer des commandes.'}
                        </p>
                        <button
                          onClick={() => setShowNewSupplierModal(true)}
                          className="mt-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-sm active:scale-95"
                        >
                          <Plus className="w-4 h-4 stroke-[3]" /> + Nouveau Fournisseur
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredSuppliers.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/80 transition font-sans">
                      <td className="p-3 font-mono">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-slate-900">{s.code}</span>
                          <span
                            className={clsx(
                              'w-2 h-2 rounded-full inline-block',
                              s.is_active ? 'bg-emerald-500' : 'bg-slate-300'
                            )}
                            title={s.is_active ? 'Fournisseur actif' : 'Fournisseur inactif'}
                          />
                        </div>
                      </td>
                      <td className="p-3">
                        <p className="font-bold text-slate-900">{s.company_name || s.name}</p>
                        {s.contact_person && (
                          <p className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                            <span className="text-slate-400 font-normal">Contact :</span>
                            <span className="font-medium text-slate-700">{s.contact_person}</span>
                          </p>
                        )}
                      </td>
                      <td className="p-3 font-mono">
                        {s.ifu_number ? (
                          <span className="px-2 py-0.5 bg-blue-50 text-blue-700 border border-blue-200/60 rounded text-[11px] font-bold">
                            {s.ifu_number}
                          </span>
                        ) : (
                          <span className="text-slate-400 text-[11px] italic">Non renseigné</span>
                        )}
                      </td>
                      <td className="p-3 text-slate-700 font-mono">
                        <div>
                          <p className="font-bold text-slate-900">{s.phone}</p>
                          {s.email && <p className="text-[11px] text-slate-500 lowercase font-sans">{s.email}</p>}
                        </div>
                      </td>
                      <td className="p-3 text-slate-600">
                        <p className="font-semibold text-slate-800">{s.city || 'Cotonou'}</p>
                        {s.address && (
                          <p className="text-[10px] text-slate-400 truncate max-w-xs">{s.address}</p>
                        )}
                      </td>
                      <td className="p-3 text-center font-mono">
                        <span className="px-2 py-0.5 bg-slate-100 text-slate-700 rounded text-[11px]">
                          {s.payment_terms_days ? `${s.payment_terms_days} j` : 'Comptant'}
                        </span>
                      </td>
                      <td className="p-3 text-right font-black font-mono">
                        {(s.current_payable || s.current_debt || 0) > 0 ? (
                          <span className="text-rose-600 bg-rose-50 px-2 py-0.5 rounded font-black">
                            {fmt(s.current_payable || s.current_debt || 0)}
                          </span>
                        ) : (
                          <span className="text-emerald-600">0 FCFA</span>
                        )}
                      </td>
                      <td className="p-3 text-center">
                        {(s.current_payable || s.current_debt || 0) > 0 ? (
                          <button
                            onClick={() => {
                              setSelectedSupplierForPay(s)
                              setPaymentAmount(s.current_payable || s.current_debt || 0)
                              setShowPaymentModal(true)
                            }}
                            className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold shadow-sm"
                          >
                            Régler
                          </button>
                        ) : (
                          <span className="text-slate-400 text-[11px]">—</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── MODAL IMPRESSION BON DE COMMANDE A4 ───────────────────────────────── */}
      <ModalPortal isOpen={!!printedPo} onClose={() => setPrintedPo(null)} id="modal-po-print">
        <div className="bg-white rounded-3xl shadow-2xl p-6 max-w-2xl w-full border border-slate-200 max-h-[92vh] overflow-y-auto">
          <div className="flex justify-between items-center pb-3 border-b border-slate-100 mb-4">
            <h3 className="font-black text-slate-900 text-base">Bon de Commande Officiel</h3>
            <div className="flex items-center gap-2">
              <button
                onClick={() => window.print()}
                className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1 shadow-sm"
              >
                <Printer className="w-3.5 h-3.5" /> Imprimer BC
              </button>
              <button onClick={() => setPrintedPo(null)} className="text-slate-400 hover:text-slate-600 p-1">
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="p-6 bg-white border border-slate-200 rounded-2xl space-y-5 text-xs font-sans text-slate-800">
            <div className="flex justify-between items-start border-b border-slate-200 pb-4">
              <div className="flex items-center gap-3">
                {company?.logo_url ? (
                  <img
                    src={company.logo_url}
                    alt="Logo Entreprise"
                    className="w-14 h-14 object-contain rounded-lg border border-slate-200 bg-white p-1 shadow-xs"
                  />
                ) : null}
                <div>
                  <h2 className="text-lg font-black text-slate-900 uppercase">{company?.name ?? 'GESTIO 229'}</h2>
                  <p className="text-slate-500">IFU : {company?.ifu_number || 'Non renseigné'}</p>
                  <p className="text-slate-500">{company?.address || 'Cotonou, République du Bénin'}</p>
                </div>
              </div>
              <div className="text-right">
                <span className="px-3 py-1 bg-indigo-100 text-indigo-900 rounded-lg font-black text-xs">
                  BON DE COMMANDE
                </span>
                <p className="font-mono font-bold text-sm mt-1.5">{printedPo?.reference}</p>
                <p className="text-slate-500">Date : {new Date(printedPo?.date || '').toLocaleDateString('fr-BJ')}</p>
              </div>
            </div>

            <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
              <span className="text-[10px] uppercase font-bold text-slate-400">Fournisseur :</span>
              <p className="text-sm font-bold text-slate-900">{printedPo?.supplierName}</p>
            </div>

            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                <tr>
                  <th className="p-2.5">Désignation</th>
                  <th className="p-2.5 text-center">Unité (UCD)</th>
                  <th className="p-2.5 text-center">Quantité</th>
                  <th className="p-2.5 text-right">Prix Unitaire TTC</th>
                  <th className="p-2.5 text-right">Total TTC</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {printedPo?.items && printedPo.items.length > 0 ? (
                  printedPo.items.map((it, idx) => (
                    <tr key={idx}>
                      <td className="p-2.5 font-sans font-semibold text-slate-900">{it.productName}</td>
                      <td className="p-2.5 text-center text-slate-500 font-sans">{it.ucdUnit}</td>
                      <td className="p-2.5 text-center font-bold text-slate-900">{it.qty}</td>
                      <td className="p-2.5 text-right">{fmt(it.unitPrice)}</td>
                      <td className="p-2.5 text-right font-black text-indigo-900">{fmt(it.total)}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td className="p-2.5 font-sans font-semibold text-slate-900">{printedPo?.productName}</td>
                    <td className="p-2.5 text-center text-slate-500 font-sans">{printedPo?.ucdUnit}</td>
                    <td className="p-2.5 text-center font-bold text-slate-900">{printedPo?.qtyOrderedUcd}</td>
                    <td className="p-2.5 text-right">{fmt(printedPo?.unitPriceUcd || 0)}</td>
                    <td className="p-2.5 text-right font-black text-indigo-900">{fmt(printedPo?.totalTtc || 0)}</td>
                  </tr>
                )}
              </tbody>
            </table>

            <div className="flex justify-between pt-6 border-t border-slate-200">
              <div className="text-center w-40">
                <p className="font-bold text-slate-700">Demandeur / Magasinier</p>
                <p className="text-slate-400 text-[10px] mt-1">{printedPo?.signatures.magasinier}</p>
                <div className="h-10 border-b border-dashed border-slate-300 w-32 mx-auto mt-2" />
              </div>
              <div className="text-center w-40">
                <p className="font-bold text-slate-700">Direction / Gérant</p>
                <p className="text-slate-400 text-[10px] mt-1">{printedPo?.signatures.gerant || 'Signature'}</p>
                <div className="h-10 border-b border-dashed border-slate-300 w-32 mx-auto mt-2" />
              </div>
            </div>
          </div>
        </div>
      </ModalPortal>

      {/* ── MODAL IMPRESSION BON DE RÉCEPTION (BL) A4 (RÈGLE 20) ─────────────── */}
      <ModalPortal isOpen={!!printedBl} onClose={() => setPrintedBl(null)} id="modal-bl-print">
        <div className="bg-white rounded-3xl shadow-2xl p-6 max-w-2xl w-full border border-slate-200 max-h-[92vh] overflow-y-auto">
          <div className="flex justify-between items-center pb-3 border-b border-slate-100 mb-4">
            <h3 className="font-black text-slate-900 text-base">Bon de Réception Marchandises (BL)</h3>
            <div className="flex items-center gap-2">
              <button
                onClick={() => window.print()}
                className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1 shadow-sm"
              >
                <Printer className="w-3.5 h-3.5" /> Imprimer BL (PDF A4)
              </button>
              <button onClick={() => setPrintedBl(null)} className="text-slate-400 hover:text-slate-600 p-1">
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="p-6 bg-white border border-slate-200 rounded-2xl space-y-5 text-xs font-sans text-slate-800">
            <div className="flex justify-between items-start border-b border-slate-200 pb-4">
              <div>
                <h2 className="text-lg font-black text-slate-900 uppercase">{company?.name ?? 'GESTIO 229'}</h2>
                <p className="text-slate-500">Service Entrepôt & Gestion des Stocks</p>
              </div>
              <div className="text-right">
                <span className="px-3 py-1 bg-emerald-100 text-emerald-900 rounded-lg font-black text-xs">
                  BON DE RÉCEPTION
                </span>
                <p className="font-mono font-bold text-sm mt-1.5">{printedBl?.blRef}</p>
                <p className="text-slate-500">BC Origine : {printedBl?.bcReference}</p>
                <p className="text-slate-500">Date : {new Date(printedBl?.date || '').toLocaleDateString('fr-BJ')}</p>
              </div>
            </div>

            <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
              <span className="text-[10px] uppercase font-bold text-slate-400">Fournisseur :</span>
              <p className="text-sm font-bold text-slate-900">{printedBl?.supplierName}</p>
            </div>

            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                <tr>
                  <th className="p-2.5">Article Réceptionné</th>
                  <th className="p-2.5 text-center">Quantité Commandée</th>
                  <th className="p-2.5 text-center">Quantité Reçue Magasin</th>
                  <th className="p-2.5 text-center">Écart Constaté</th>
                  <th className="p-2.5 text-center">Conformité</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {printedBl?.items && printedBl.items.length > 0 ? (
                  printedBl.items.map((it, idx) => (
                    <tr key={idx}>
                      <td className="p-2.5 font-sans font-semibold text-slate-900">{it.productName}</td>
                      <td className="p-2.5 text-center">{it.qtyOrdered} {it.ucdUnit}</td>
                      <td className="p-2.5 text-center font-black text-emerald-700 bg-emerald-50/50">{it.receivedQty} {it.ucdUnit}</td>
                      <td className="p-2.5 text-center">
                        <span className={clsx('px-2 py-0.5 rounded-full text-[10px]', it.ecart === 0 ? 'bg-slate-100 text-slate-600' : 'bg-amber-100 text-amber-800')}>
                          {it.ecart > 0 ? `+${it.ecart}` : it.ecart}
                        </span>
                      </td>
                      <td className="p-2.5 text-center font-sans font-bold text-emerald-800">{printedBl?.status}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td className="p-2.5 font-sans font-semibold text-slate-900">{printedBl?.productName}</td>
                    <td className="p-2.5 text-center">{printedBl?.qtyOrdered}</td>
                    <td className="p-2.5 text-center font-black text-emerald-700 bg-emerald-50/50">{printedBl?.qtyReceived}</td>
                    <td className="p-2.5 text-center">{printedBl?.ecart}</td>
                    <td className="p-2.5 text-center font-sans font-bold text-emerald-800">{printedBl?.status}</td>
                  </tr>
                )}
              </tbody>
            </table>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-[11px] text-slate-600">
              <p className="font-bold text-slate-800">Mention de Conformité Stock Magasin :</p>
              <p>
                Atteste que la quantité de <strong>{printedBl?.qtyReceived}</strong> a été physiquement contrôlée et versée dans le Stock Magasin (UCD).
              </p>
            </div>

            <div className="flex justify-between pt-6 border-t border-slate-200">
              <div className="text-center w-40">
                <p className="font-bold text-slate-700">Le Livreur / Fournisseur</p>
                <div className="h-10 border-b border-dashed border-slate-300 w-32 mx-auto mt-2" />
              </div>
              <div className="text-center w-40">
                <p className="font-bold text-slate-700">Le Réceptionnaire (Magasinier)</p>
                <div className="h-10 border-b border-dashed border-slate-300 w-32 mx-auto mt-2" />
              </div>
            </div>
          </div>
        </div>
      </ModalPortal>

      {/* ── MODAL RÈGLEMENT FOURNISSEUR ────────────────────────────────────────── */}
      <ModalPortal isOpen={showPaymentModal && !!selectedSupplierForPay} onClose={() => setShowPaymentModal(false)} id="modal-supplier-pay">
        <div className="bg-white rounded-3xl shadow-2xl p-6 max-w-md w-full border border-slate-200">
          <div className="flex justify-between items-center pb-3 border-b border-slate-100 mb-4">
            <h3 className="font-black text-slate-900 text-base flex items-center gap-2">
              <DollarSign className="w-5 h-5 text-emerald-600" />
              Règlement Dette Fournisseur
            </h3>
            <button onClick={() => setShowPaymentModal(false)} className="text-slate-400 hover:text-slate-600 p-1">
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="space-y-4 text-xs">
            <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
              <p className="text-slate-500 text-[11px]">Fournisseur bénéficiaire :</p>
              <p className="font-bold text-sm text-slate-900">{selectedSupplierForPay?.company_name || selectedSupplierForPay?.name}</p>
              <div className="flex justify-between mt-2 pt-2 border-t border-slate-200 text-xs">
                <span className="text-slate-500">Dette exigible actuelle :</span>
                <span className="font-black font-mono text-rose-600">
                  {fmt(selectedSupplierForPay?.current_payable || selectedSupplierForPay?.current_debt || 0)}
                </span>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Montant à régler (FCFA)</label>
              <input
                type="number"
                min={1}
                max={selectedSupplierForPay?.current_payable || selectedSupplierForPay?.current_debt || 0}
                value={paymentAmount}
                onChange={(e) => setPaymentAmount(parseFloat(e.target.value) || 0)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono font-bold text-sm text-indigo-900 focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Mode de règlement</label>
              <select
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value as any)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-indigo-500"
              >
                <option value="especes">Espèces (Débit Coffre-fort / Caisse)</option>
                <option value="momo">Mobile Money (Débit Compte Marchand)</option>
                <option value="virement">Virement Bancaire (Débit Banque)</option>
                <option value="cheque">Chèque (Débit Banque)</option>
              </select>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowPaymentModal(false)}
                className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl font-semibold hover:bg-slate-50"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={handleProcessPayment}
                disabled={paymentAmount <= 0 || isProcessingPayment}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold transition flex items-center gap-1.5 shadow-sm disabled:opacity-50"
              >
                {isProcessingPayment ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Règlement...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Confirmer le Règlement</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </ModalPortal>

      {/* ── MODAL NOUVELLE DETTE FOURNISSEUR ─────────────────────────────────── */}
      <ModalPortal isOpen={showNewDebtModal} onClose={() => setShowNewDebtModal(false)} id="modal-new-debt">
        <div className="bg-white rounded-3xl shadow-2xl p-6 max-w-md w-full border border-slate-200">
          <div className="flex justify-between items-center pb-3 border-b border-slate-100 mb-4">
            <h3 className="font-black text-slate-900 text-base flex items-center gap-2">
              <Plus className="w-5 h-5 text-rose-600" />
              Déclarer une Dette Fournisseur
            </h3>
            <button onClick={() => setShowNewDebtModal(false)} className="text-slate-400 hover:text-slate-600 p-1">
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleCreateNewDebt} className="space-y-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Fournisseur Partenaire *</label>
              <select
                required
                value={newDebtSupplierId}
                onChange={(e) => setNewDebtSupplierId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-indigo-500"
              >
                <option value="">Sélectionner un fournisseur</option>
                {suppliers.map(s => (
                  <option key={s.id} value={s.id}>{s.company_name || s.name} ({s.code})</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Réf. Facture / Bon de Livraison *</label>
              <input
                type="text"
                required
                placeholder="Ex: BL-2026-089 ou FAC-9902"
                value={newDebtRef}
                onChange={(e) => setNewDebtRef(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono font-bold text-slate-900 focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Montant Total TTC Dû (FCFA) *</label>
              <input
                type="number"
                min={1}
                required
                placeholder="0"
                value={newDebtAmount || ''}
                onChange={(e) => setNewDebtAmount(parseFloat(e.target.value) || 0)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono font-bold text-sm text-rose-600 focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Date d'échéance</label>
              <input
                type="date"
                value={newDebtDueDate}
                onChange={(e) => setNewDebtDueDate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs text-slate-700 focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowNewDebtModal(false)}
                className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl font-semibold hover:bg-slate-50"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={!newDebtSupplierId || newDebtAmount <= 0 || isProcessingDebt}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold transition flex items-center gap-1.5 shadow-sm disabled:opacity-50"
              >
                {isProcessingDebt ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Enregistrement...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Enregistrer la Dette</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </ModalPortal>

      {/* Modals de création et réception */}
      <NewSupplierModal
        isOpen={showNewSupplierModal}
        onClose={() => setShowNewSupplierModal(false)}
        onSuccess={handleSupplierCreated}
        nextSupplierIndex={suppliers.length + 1}
      />
      <PurchaseOrderModal
        isOpen={showPoModal}
        onClose={() => setShowPoModal(false)}
        onSuccess={handleCreatePoSuccess}
        sectorSlug={currentSectorSlug}
        circuit={isRestaurant ? circuitFournisseur : undefined}
        initialSuppliers={suppliers}
      />
      <ReceiveBlModal
        isOpen={showReceiveModal}
        onClose={() => setShowReceiveModal(false)}
        po={selectedPoForReceive}
        onSuccess={handleReceiveBlSuccess}
      />
    </div>
  )
}

export default FournisseursPage
