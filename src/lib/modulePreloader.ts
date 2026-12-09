// =============================================================================
// GESTIO 229 SaaS — Preloader : Préchargement intelligent des modules en idle
// =============================================================================
// Utilise requestIdleCallback (ou fallback setTimeout) pour charger les chunks JS
// des modules les plus fréquents en arrière-plan sans bloquer le fil d'exécution.
// =============================================================================

export function preloadCommonModules(): void {
  const idleCallback =
    typeof window !== 'undefined' && 'requestIdleCallback' in window
      ? (window as any).requestIdleCallback
      : (cb: () => void) => setTimeout(cb, 2500)

  idleCallback(() => {
    // Préchargement progressif en arrière-plan pour ne jamais ralentir le chargement initial (< 3s)
    setTimeout(() => {
      import('../pages/dashboard/vente-pos/POSPage').catch(() => {})
    }, 1500)
    setTimeout(() => {
      import('../pages/dashboard/caisse/CaissePage').catch(() => {})
      import('../pages/dashboard/stocks/StocksPage').catch(() => {})
    }, 3500)
    setTimeout(() => {
      import('../pages/dashboard/clients/ClientsPage').catch(() => {})
      import('../pages/dashboard/DashboardPage').catch(() => {})
    }, 5500)
  })
}
