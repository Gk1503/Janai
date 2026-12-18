import { Route } from 'react-router-dom'
import AdminComingSoon from '../components/AdminComingSoon'
import AdminLayout from '../components/AdminLayout'
import DeliveryLayout from '../components/DeliveryLayout'
import DeliveryProtectedRoute from '../components/DeliveryProtectedRoute'
import ProtectedRoute from '../components/ProtectedRoute'
import RequirePermission from '../components/RequirePermission'
import AdminAccountPage from '../pages/AdminAccountPage'
import AdminActivityPage from '../pages/AdminActivityPage'
import AdminHomePage from '../pages/AdminHomePage'
import AdminDealsPage from '../pages/AdminDealsPage'
import AdminReportsPage from '../pages/AdminReportsPage'
import AdminStockReportsPage from '../pages/AdminStockReportsPage'
import AdminSettingsPage from '../pages/AdminSettingsPage'
import DeliveryDashboardPage from '../pages/DeliveryDashboardPage'
import DeliverySettingsPage from '../pages/DeliverySettingsPage'
import AdminStaffPage from '../pages/AdminStaffPage'
import AdminDeliveryStaffPage from '../pages/AdminDeliveryStaffPage'
import AdminDeliveryManagementPage from '../pages/AdminDeliveryManagementPage'
import AdminCategoriesPage from '../pages/AdminCategoriesPage'
import AdminCustomerDetailPage from '../pages/AdminCustomerDetailPage'
import AdminCustomersPage from '../pages/AdminCustomersPage'
import AdminProductsPage from '../pages/AdminProductsPage'
import AdminVendorsPage from '../pages/AdminVendorsPage'
import AdminVendorDetailPage from '../pages/AdminVendorDetailPage'
import AdminInventoryPage from '../pages/AdminInventoryPage'
import AdminStockPage from '../pages/AdminStockPage'
import { AdminBulkOrdersPage, AdminOrdersPage, AdminPreOrdersPage } from '../pages/AdminOrderPages'

// The rider portal and the admin panel, shared by the website (App.jsx) and the staff app
// (app/StaffApp.jsx) so both always have the same pages behind the same permission checks.
// These return <Route> elements (not components) because <Routes> only accepts routes as children.

export function deliveryRoutes() {
  return <Route element={<DeliveryProtectedRoute />}>
    <Route element={<DeliveryLayout />}>
      <Route path="delivery" element={<DeliveryDashboardPage />} />
      <Route path="delivery/settings" element={<DeliverySettingsPage />} />
    </Route>
  </Route>
}

// `bottomBar` is the staff app's tab bar (see components/AdminLayout.jsx); the website has none.
export function adminRoutes({ bottomBar = null } = {}) {
  return <Route element={<ProtectedRoute admin />}>
    <Route element={<AdminLayout bottomBar={bottomBar} />}>
      {/* Every group below is permission-gated: a page that is not allowed never mounts, so it fetches nothing.
          The same permissions are enforced again by the backend on every API call. */}
      <Route path="admin" element={<AdminHomePage />} />
      {/* Personal account settings for any staff/owner with panel access — no extra permission needed
          beyond ProtectedRoute's own hasPanelAccess check; the page itself redirects the owner to the
          business Settings below. */}
      <Route path="admin/account" element={<AdminAccountPage />} />
      {/* The live feed, for every owner and staff account; the server filters each entry by permission. */}
      <Route path="admin/activity" element={<AdminActivityPage />} />
      <Route element={<RequirePermission any={['products:view', 'inventory:update']} />}>
        <Route path="admin/products" element={<AdminProductsPage />} />
      </Route>
      <Route element={<RequirePermission any={['products:view', 'products:manage', 'inventory:update']} />}>
        <Route path="admin/inventory" element={<AdminInventoryPage />} />
        <Route path="admin/stock" element={<AdminStockPage />} />
      </Route>
      {/* Same permission model as the existing per-product vendor data (productController.js's
          canViewSupplierCosts / productRoutes.js's vendorRead). */}
      <Route element={<RequirePermission any={['products:manage', 'inventory:update']} />}>
        <Route path="admin/vendors" element={<AdminVendorsPage />} />
        <Route path="admin/vendors/:vendorId" element={<AdminVendorDetailPage />} />
      </Route>
      <Route element={<RequirePermission any={['orders:view']} />}>
        {/* :view is the status tab (pending, processing, ...); the list stays mounted while switching tabs */}
        <Route path="admin/orders/:view?" element={<AdminOrdersPage />} />
      </Route>
      <Route element={<RequirePermission any={['preorders:view']} />}>
        <Route path="admin/pre-orders" element={<AdminPreOrdersPage key="pre-all" view="all" />} />
        <Route path="admin/pre-orders/scheduled" element={<AdminPreOrdersPage key="pre-scheduled" view="scheduled" />} />
      </Route>
      <Route element={<RequirePermission any={['bulk:view']} />}>
        <Route path="admin/bulk-orders" element={<AdminBulkOrdersPage key="bulk-all" view="all" />} />
        <Route path="admin/bulk-orders/requests" element={<AdminBulkOrdersPage key="bulk-requests" view="requests" />} />
      </Route>
      <Route element={<RequirePermission any={['categories:manage']} />}>
        <Route path="admin/categories" element={<AdminCategoriesPage />} />
      </Route>
      <Route element={<RequirePermission any={['customers:view']} />}>
        <Route path="admin/customers" element={<AdminCustomersPage />} />
        <Route path="admin/customers/:id" element={<AdminCustomerDetailPage />} />
      </Route>
      <Route element={<RequirePermission ownerOnly />}>
        <Route path="admin/staff" element={<AdminStaffPage />} />
        <Route path="admin/delivery-staff" element={<AdminDeliveryStaffPage />} />
        <Route path="admin/settings" element={<AdminSettingsPage />} />
        <Route path="admin/reports" element={<AdminReportsPage />} />
        <Route path="admin/deals" element={<AdminDealsPage />} />
        <Route path="admin/stock-reports" element={<AdminStockReportsPage />} />
      </Route>
      <Route element={<RequirePermission any={['delivery:view']} />}>
        <Route path="admin/delivery" element={<AdminDeliveryManagementPage />} />
      </Route>
      {/* Everything else under /admin is a placeholder and owner-only. */}
      <Route element={<RequirePermission ownerOnly />}>
        <Route path="admin/*" element={<AdminComingSoon />} />
      </Route>
    </Route>
  </Route>
}
