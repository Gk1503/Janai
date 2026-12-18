import { BrowserRouter, Route, Routes } from 'react-router-dom'
import Layout from './components/Layout'
import ProtectedRoute from './components/ProtectedRoute'
import ScrollToTop from './components/ScrollToTop'
import { AuthProvider, CartProvider, ToastProvider } from './context/AppContexts'
import { LiveProvider } from './context/LiveContext'
import { DialogProvider } from './components/DialogProvider'
import { DeliveryProvider } from './components/DeliveryProvider'
import DeliveryLoginPage from './pages/DeliveryLoginPage'
import { AboutPage, AdminLoginPage, ContactPage, ForgotPasswordPage, LoginPage, RegisterPage } from './pages/AccountPages'
import BulkOrdersPage from './pages/BulkOrdersPage'
import BulkOrderDetailPage from './pages/BulkOrderDetailPage'
import NotFoundPage from './pages/NotFoundPage'
import { CartPage, CheckoutPage, OrderDetailPage, OrdersPage, PreOrdersPage, ProfilePage } from './pages/OrderPages'
import { BestDealsPage, SeasonalDealsPage } from './pages/DealPages'
import { HomePage, ProductPage, ShopPage } from './pages/StorePages'
import { adminRoutes, deliveryRoutes } from './routes/StaffRoutes'
import './Janai.css'

export default function App() {
  return <ToastProvider><DialogProvider><AuthProvider><LiveProvider><CartProvider><DeliveryProvider><BrowserRouter><ScrollToTop /><Routes>
    <Route element={<Layout />}>
      <Route index element={<HomePage />} />
      <Route path="shop" element={<ShopPage />} />
      <Route path="best-deals" element={<BestDealsPage />} />
      <Route path="seasonal-deals" element={<SeasonalDealsPage />} />
      <Route path="product/:id" element={<ProductPage />} />
      <Route path="products/:id" element={<ProductPage />} />
      <Route path="cart" element={<CartPage />} />
      <Route path="pre-orders" element={<PreOrdersPage />} />
      <Route path="bulk-orders" element={<BulkOrdersPage />} />
      <Route path="about" element={<AboutPage />} />
      <Route path="contact" element={<ContactPage />} />
      <Route path="login" element={<LoginPage />} />
      <Route path="register" element={<RegisterPage />} />
      <Route path="forgot-password" element={<ForgotPasswordPage />} />
      <Route element={<ProtectedRoute />}>
        <Route path="checkout" element={<CheckoutPage />} />
        <Route path="orders" element={<OrdersPage />} />
        <Route path="orders/:id" element={<OrderDetailPage />} />
        <Route path="bulk-orders/:id" element={<BulkOrderDetailPage />} />
        <Route path="profile" element={<ProfilePage />} />
      </Route>
      <Route path="404" element={<NotFoundPage />} />
      <Route path="*" element={<NotFoundPage />} />
    </Route>
    <Route path="delivery/login" element={<DeliveryLoginPage />} />
    {deliveryRoutes()}

    <Route path="admin/login" element={<AdminLoginPage />} />
    {adminRoutes()}
  </Routes></BrowserRouter></DeliveryProvider></CartProvider></LiveProvider></AuthProvider></DialogProvider></ToastProvider>
}
