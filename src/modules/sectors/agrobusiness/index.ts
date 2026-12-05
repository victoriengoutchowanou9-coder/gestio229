// =============================================================================
// GESTIO 229 SaaS — Sous-Logiciel Dédié: Agro-Business & Élevage
// =============================================================================

export const SECTOR_MANIFEST = {
  slug: 'agrobusiness',
  name: 'Agro-Business & Élevage',
  emoji: '🌱',
  color: '#22c55e',
  category: 'Agriculture & Élevage',
  modules: [
    'Dashboard',
    'Exploitations',
    'CalendrierTaches',
    'Agriculture',
    'Aviculture',
    'Pisciculture',
    'Elevages',
    'Operations',
    'Liaisons',
    'Rentabilite',
    'Vente',
    'Stocks',
    'Caisse',
    'Tresorerie',
    'Clients',
    'Fournisseurs',
    'Depenses',
    'Reporting'
  ]
}

export { default as Dashboard } from './Dashboard'
export { default as Exploitations } from '../../../pages/dashboard/agrobusiness/AgroExploitationsPage'
export { default as CalendrierTaches } from '../../../pages/dashboard/agrobusiness/AgroCalendrierTachesPage'
export { default as Agriculture } from '../../../pages/dashboard/agrobusiness/AgroAgriculturePage'
export { default as Aviculture } from '../../../pages/dashboard/agrobusiness/AgroAviculturePage'
export { default as Pisciculture } from '../../../pages/dashboard/agrobusiness/AgroPisciculturePage'
export { default as Elevages } from '../../../pages/dashboard/agrobusiness/AgroPorcsEtEspecesPage'
export { default as Operations } from '../../../pages/dashboard/agrobusiness/AgroOperationsPage'
export { default as Liaisons } from '../../../pages/dashboard/agrobusiness/AgroLiaisonsPage'
export { default as Rentabilite } from '../../../pages/dashboard/agrobusiness/AgroRentabilitePage'
export { default as Vente } from './Vente'
export { default as Stocks } from './Stocks'
export { default as Caisse } from './Caisse'
export { default as Tresorerie } from './Tresorerie'
export { default as Clients } from './Clients'
export { default as Fournisseurs } from './Fournisseurs'
export { default as Depenses } from './Depenses'
export { default as Reporting } from './Reporting'

export default SECTOR_MANIFEST
