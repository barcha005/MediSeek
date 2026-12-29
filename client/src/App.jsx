import { Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { Navbar } from './components/Navbar.jsx';
import { Footer } from './components/Footer.jsx';
import { HomePage } from './pages/HomePage.jsx';
import { AboutPage } from './pages/AboutPage.jsx';
import { ContactPage } from './pages/ContactPage.jsx';
import { FAQPage } from './pages/FAQPage.jsx';
import { LoginPage, PasswordResetPage, RegisterPage } from './pages/AuthPages.jsx';
import {
  CustomerDashboardLayout, CustomerOrdersPage, CustomerOverview, CustomerSettingsPage,
  SellerDashboardLayout, SellerInventoryPage, SellerOrdersPage, SellerOverview, SellerSettingsPage,
} from './dashboard/DashboardPages.jsx';
import { ProtectedRoute } from './auth/ProtectedRoute.jsx';
import { AdminLayout } from './admin/AdminLayout.jsx';
import { AdminOverview } from './admin/AdminOverview.jsx';
import { AdminDataPage, AdminReportsPage, AdminSettingsPage } from './admin/AdminPages.jsx';
import { CustomerAddressesPage, CustomerCartPage, CustomerCheckoutPage, CustomerMedicineDetailPage, CustomerMedicineSearchPage, CustomerPharmaciesPage, CustomerPharmacyDetailsPage } from './dashboard/CustomerCommerce.jsx';
import { CustomerMedicineAssistantPage, FindNearbyMedicinePage } from './dashboard/MedicineFinder.jsx';

function PublicLayout() {
  return <div className="app-shell"><Navbar /><Outlet /><Footer /></div>;
}

export default function App() {
  return <Routes>
    <Route element={<PublicLayout />}>
      <Route path="/" element={<HomePage />} />
      <Route path="/about" element={<AboutPage />} />
      <Route path="/contact" element={<ContactPage />} />
      <Route path="/faq" element={<FAQPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/reset-password" element={<PasswordResetPage />} />
      <Route path="/seller/login" element={<Navigate to="/login" replace />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/seller/register" element={<Navigate to="/register?type=seller" replace />} />
    </Route>
    <Route path="/account" element={<ProtectedRoute roles={['CUSTOMER']}><CustomerDashboardLayout /></ProtectedRoute>}>
      <Route index element={<CustomerOverview />} />
      <Route path="orders" element={<CustomerOrdersPage />} />
      <Route path="search" element={<CustomerMedicineSearchPage />} />
      <Route path="find-medicine" element={<FindNearbyMedicinePage />} />
      <Route path="medicine-assistant" element={<CustomerMedicineAssistantPage />} />
      <Route path="medicines/:medicineId" element={<CustomerMedicineDetailPage />} />
      <Route path="pharmacies" element={<CustomerPharmaciesPage />} />
      <Route path="pharmacies/:pharmacyId" element={<CustomerPharmacyDetailsPage />} />
      <Route path="cart" element={<CustomerCartPage />} />
      <Route path="checkout" element={<CustomerCheckoutPage />} />
      <Route path="addresses" element={<CustomerAddressesPage />} />
      <Route path="settings" element={<CustomerSettingsPage />} />
    </Route>
    <Route path="/seller/dashboard" element={<ProtectedRoute roles={['SELLER']}><SellerDashboardLayout /></ProtectedRoute>}>
      <Route index element={<SellerOverview />} />
      <Route path="inventory" element={<SellerInventoryPage />} />
      <Route path="orders" element={<SellerOrdersPage />} />
      <Route path="settings" element={<SellerSettingsPage />} />
    </Route>
    <Route path="*" element={<Navigate to="/" replace />} />
    <Route path="/admin" element={<ProtectedRoute roles={['ADMIN']}><AdminLayout /></ProtectedRoute>}>
      <Route index element={<AdminOverview />} />
      <Route path="users" element={<AdminDataPage section="users" />} />
      <Route path="pharmacies" element={<AdminDataPage section="pharmacies" />} />
      <Route path="medicines" element={<AdminDataPage section="medicines" />} />
      <Route path="orders" element={<AdminDataPage section="orders" />} />
      <Route path="complaints" element={<AdminDataPage section="complaints" />} />
      <Route path="reviews" element={<AdminDataPage section="reviews" />} />
      <Route path="notifications" element={<AdminDataPage section="notifications" />} />
      <Route path="reports" element={<AdminReportsPage />} />
      <Route path="audit-logs" element={<AdminDataPage section="audit-logs" />} />
      <Route path="settings" element={<AdminSettingsPage />} />
    </Route>
  </Routes>;
}
