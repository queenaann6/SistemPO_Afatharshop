import React, { useState, useMemo, useEffect, useRef } from 'react';
import Header from './components/Header';
import HeroBanner from './components/HeroBanner';
import FilterSection from './components/FilterSection';
import SaleSection from './components/SaleSection';
import PreOrderSection from './components/PreOrderSection';
import CatalogGrid from './components/CatalogGrid';
import ProductDetailPage from './components/ProductDetailPage';
import CartPage from './components/CartPage';
import CheckoutPage from './components/CheckoutPage';
import LoginPage from './components/LoginPage';
import RegisterPage from './components/RegisterPage';
import { formatRupiah } from './utils/formatRupiah';
import LogoutSuccessPage from './components/LogoutSuccessPage';
import Footer from './components/Footer';
import LoginPromptModal from './components/LoginPromptModal';
import SuccessAddToCartModal from './components/SuccessAddToCartModal';
import ProfileModal from './components/ProfileModal';
import OrdersModal from './components/OrdersModal';
import WishlistModal from './components/WishlistModal';
import MitraDashboard from './components/dashboard/mitra/MitraDashboard';
import PurchasingDashboard from './components/dashboard/purchasing/PurchasingDashboard';
import FinanceDashboard from './components/dashboard/finance/FinanceDashboard';
import OwnerDashboard from './components/dashboard/owner/OwnerDashboard';
import { createSeedData, PAY } from './components/dashboard/poCore';
import { openInvoicePrintTab } from './utils/printInvoice';
import { dpPercentFor } from './utils/terminScheme';
import {
  alignCoreOrdersToProducts,
  buildMitraList,
  coreBrandsToProject,
  coreOrdersToProject,
  coreProductsToProject,
  couriersToCore,
  normalizeLevel,
  paymentToDeposit,
  projectBrandsToCore,
  projectOrderToCore,
  projectOrdersToCore,
  projectPaymentToCoreOrder,
  projectProductsToCore
} from './components/dashboard/projectBridge';
import Toast from './components/Toast';
import { BRANDS, PRODUCTS, ROLES } from './data/mockData';
import { api, mediaUrl, tokenStore } from './services/api';
import {
  brandIdFor,
  buildOrderPayload,
  dbId,
  mapApiUser,
  mapBankAccount,
  mapBatchToCore,
  mapBrands,
  mapBrandToCore,
  mapCartItems,
  mapCategories,
  mapCourier,
  mapDepositToCore,
  mapNotificationToHeader,
  mapOrderToProjectOrder,
  mapPaymentRequestToCore,
  mapPaymentToLedger,
  mapProducts,
  mapSettings,
  mapSupplier,
  mapUserToMitra,
  mapUserToTeam,
  roleIdFromApiUser
} from './services/adapters';
import { syncAddressBookFromApi } from './components/dashboard/mitra/mitraAddressBook';

const getCleanStoredAvatar = () => {
  if (typeof window === 'undefined') return '';
  const stored = localStorage.getItem('afatharshop_user_avatar');
  if (stored && stored.includes('unsplash.com')) {
    localStorage.removeItem('afatharshop_user_avatar');
    return '';
  }
  return stored || '';
};

const DEFAULT_USER = {
  name: 'Mitra',
  role: 'Mitra Distributor',
  roleId: 'mitra',
  avatar: getCleanStoredAvatar(),
  balance: 'Rp 0',
  totalBill: 'Rp 0',
  phone: '',
  email: '',
  address: ''
};

export default function App() {
  // Page Navigation: 'home' | 'catalog' | 'product_detail' | 'cart' | 'login' | 'register' | 'logout_success' | 'mitra_dashboard' | 'marketing_dashboard' | 'finance_dashboard' | 'owner_dashboard'
  const [currentPage, setCurrentPage] = useState(() => {
    if (typeof window !== 'undefined') {
      const savedPage = localStorage.getItem('afathar_current_page');
      if (savedPage && savedPage !== 'login' && savedPage !== 'logout_success') {
        return savedPage;
      }
    }
    return 'home';
  });

  // Global Catalog Products State (Published & updated strictly by Admin Marketing)
  const [products, setProducts] = useState(PRODUCTS);

  // Master kategori produk — dikelola Admin Purchasing, dipublikasikan ke filter toko
  const [poCategories, setPoCategories] = useState([]);
  const hasSyncedCategoriesRef = useRef(false);
  const storeCategories = useMemo(() => {
    const names = (poCategories || [])
      .map((c) => (typeof c === 'object' && c !== null ? String(c.name || '').trim() : String(c || '').trim()))
      .filter(Boolean);
    return ['Semua Kategori', ...Array.from(new Set(names))];
  }, [poCategories]);

  // Active Tab for Mitra Dashboard
  const [mitraActiveTab, setMitraActiveTab] = useState(() => {
    if (typeof window !== 'undefined') {
      const savedTab = localStorage.getItem('afathar_mitra_active_tab');
      if (savedTab) return savedTab;
    }
    return 'dashboard';
  });

  // Active Tab for Purchasing Dashboard
  const [purchasingInitialTab, setPurchasingInitialTab] = useState('dashboard');

  // Selected Product for Detail Page (persisted across refresh)
  const [selectedProduct, setSelectedProduct] = useState(() => {
    if (typeof window !== 'undefined') {
      const savedProduct = localStorage.getItem('afathar_selected_product');
      if (savedProduct) {
        try {
          const parsed = JSON.parse(savedProduct);
          if (parsed && typeof parsed === 'object' && (parsed.id || parsed.title)) {
            return parsed;
          }
        } catch (e) {
          console.warn('Gagal memulihkan selectedProduct dari localStorage:', e);
        }
      }
    }
    return PRODUCTS[0] || null;
  });

  // Auth States with LocalStorage Persistence to make Refresh fully stable & consistent
  const [isLoggedIn, setIsLoggedIn] = useState(() => {
    if (typeof window !== 'undefined') {
      const token = tokenStore.get();
      const savedAuth = localStorage.getItem('afathar_is_logged_in');
      if (token) return savedAuth !== 'false';
    }
    return false;
  });

  const [currentUser, setCurrentUser] = useState(() => {
    if (typeof window !== 'undefined') {
      const token = tokenStore.get();
      const savedUser = localStorage.getItem('afathar_current_user');
      if (token && savedUser) {
        try {
          return JSON.parse(savedUser);
        } catch (e) {
          console.error(e);
        }
      }
    }
    return null;
  });

  const [activeRole, setActiveRole] = useState(() => {
    if (typeof window !== 'undefined') {
      const token = tokenStore.get();
      const savedRole = localStorage.getItem('afathar_active_role');
      if (token && savedRole) {
        try {
          return JSON.parse(savedRole);
        } catch (e) {
          console.error(e);
        }
      }
    }
    return ROLES[0];
  });

  // Sesi JWT aktif — dipakai untuk memicu sinkronisasi pesanan dari backend
  const [sessionToken, setSessionToken] = useState(() => tokenStore.get());

  // Modal States
  const [isLoginPromptOpen, setIsLoginPromptOpen] = useState(false);
  const [isSuccessCartOpen, setIsSuccessCartOpen] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [isOrdersModalOpen, setIsOrdersModalOpen] = useState(false);

  // Toast State
  const [toast, setToast] = useState({
    show: false,
    message: '',
    actionLabel: '',
    onAction: null
  });

  // Header Notifications (read/unread + navigation target)
  const [notifications, setNotifications] = useState([]);

  // Filter States
  const [selectedBrand, setSelectedBrand] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [brandSearchInput, setBrandSearchInput] = useState('');
  const [activeBrandKeyword, setActiveBrandKeyword] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [itemsPerPage, setItemsPerPage] = useState(20);
  const [sortBy, setSortBy] = useState('Harga Tertinggi');
  const [statusFilter, setStatusFilter] = useState('all');
  const [onlySaleFilter, setOnlySaleFilter] = useState(false);

  // Cart Items State
  const [cartItems, setCartItems] = useState([]);

  // Wishlist Items State
  const [wishlistItems, setWishlistItems] = useState([]);
  const [isWishlistModalOpen, setIsWishlistModalOpen] = useState(false);
  const wishlistProductIds = useMemo(
    () => wishlistItems.map((item) => Number(item.id || item.product_id)),
    [wishlistItems]
  );

  // Selected items for Checkout Page (persisted across refresh)
  const [checkoutItems, setCheckoutItems] = useState(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('afathar_checkout_items');
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) return parsed;
        } catch {
          /* ignore */
        }
      }
    }
    return [];
  });

  // Initial project orders — empty for real data testing
  const [initialMitraOrders] = useState([]);

  // Shared PO model: semua dashboard & tampilan mitra membaca state yang sama
  const poSeed = useMemo(() => createSeedData(), []);
  const [poProducts, setPoProducts] = useState(() => projectProductsToCore(products));
  const [ordersResetNonce, setOrdersResetNonce] = useState(0);
  const [coreOrders, setCoreOrders] = useState(() =>
    alignCoreOrdersToProducts(
      projectOrdersToCore(initialMitraOrders, { currentUser, seedMitra: poSeed.mitra, products }),
      projectProductsToCore(products)
    )
  );
  const [brands, setBrands] = useState(BRANDS);
  const [poBrands, setPoBrands] = useState(() => projectBrandsToCore(BRANDS));
  const [poSuppliers, setPoSuppliers] = useState(poSeed.suppliers);
  const [poMitra, setPoMitra] = useState(() => buildMitraList(coreOrders, poSeed.mitra, currentUser));
  const [poTeam, setPoTeam] = useState(poSeed.team);
  const [poDeposits, setPoDeposits] = useState(poSeed.deposits);
  const [poPaymentRequests, setPoPaymentRequests] = useState(poSeed.paymentRequests);
  const [poLedger, setPoLedger] = useState(poSeed.ledger);
  const [poSettings, setPoSettings] = useState(poSeed.settings);
  const [poTrashedOrders, setPoTrashedOrders] = useState([]);
  const [mitraPayments, setMitraPayments] = useState([]);
  const mitraOrders = useMemo(() => coreOrdersToProject(coreOrders), [coreOrders]);

  // Live synchronous balance & total bill computation for the active user
  const computedUserBalance = useMemo(() => {
    if (!currentUser || (activeRole?.id && activeRole.id !== 'mitra')) return 'Rp 0';
    if (
      sessionToken &&
      currentUser?.deposit_balance !== undefined &&
      currentUser?.deposit_balance !== null
    ) {
      return formatRupiah(Math.max(0, Number(currentUser.deposit_balance) || 0));
    }
    if (currentUser?.deposit_balance !== undefined && Number(currentUser.deposit_balance) > 0) {
      return formatRupiah(currentUser.deposit_balance);
    }
    const m = poMitra.find(
      (x) => x.name.toLowerCase() === (currentUser?.name || 'Mitra').toLowerCase()
    );
    if (m && m.deposit !== undefined && Number(m.deposit) > 0) {
      return formatRupiah(m.deposit);
    }
    const userAccDeposits = (poDeposits || [])
      .filter((d) => {
        const dName = String(d.mitraName || '').toLowerCase();
        const uName = String(currentUser?.name || 'Mitra').toLowerCase();
        const isMatch = !dName || dName.includes(uName) || uName.includes(dName);
        const st = String(d.status || '').toLowerCase();
        return isMatch && (st === 'acc' || (PAY && d.status === PAY.ACC) || st.includes('berhasil') || st.includes('terbukti'));
      })
      .reduce((sum, d) => {
        const amt = Number(d.nominal) || 0;
        if (d.type === 'used') return sum - Math.abs(amt);
        return sum + amt;
      }, 0);
    if (userAccDeposits > 0) {
      return formatRupiah(userAccDeposits);
    }
    return 'Rp 0';
  }, [poMitra, poDeposits, currentUser, activeRole?.id, sessionToken]);

  const computedUserTotalBill = useMemo(() => {
    if (!currentUser || (activeRole?.id && activeRole.id !== 'mitra')) return 'Rp 0';
    const uName = String(currentUser?.name || 'Mitra').toUpperCase();
    const uId = currentUser?.id ? `m-${currentUser.id}` : '';
    const userOrders = mitraOrders.filter((o) => {
      const mkt = String(o.marketingStatus || '').toUpperCase();
      const st = String(o.status || '').toLowerCase();
      if (o.deletedAt || mkt === 'TOLAK' || st === 'batal' || st === 'dibatalkan' || st === 'ditolak') return false;
      if (uId && o.mitraId && String(o.mitraId) === uId) return true;
      return !o.mitraName || o.mitraName.toUpperCase().includes(uName);
    });
    const sumOutstanding = userOrders.reduce((sum, o) => sum + (Number(o.sisaTagihan) || 0), 0);
    return formatRupiah(sumOutstanding);
  }, [mitraOrders, currentUser, activeRole?.id]);

  const synchronizedUser = useMemo(() => {
    if (!currentUser) return null;
    return {
      ...currentUser,
      balance: computedUserBalance,
      totalBill: computedUserTotalBill
    };
  }, [currentUser, computedUserBalance, computedUserTotalBill]);

  // Global PO Batches State (Controlled strictly by Admin Marketing - NOT Mitra)
  const [poBatches, setPoBatches] = useState([]);

  // Global Bank Accounts (Rekening Publik Toko & Rekening Pengajuan ke Owner)
  const [adminBankAccounts, setAdminBankAccounts] = useState([
    // Rekening Publik (Resmi Distributor untuk Mitra / Checkout / Deposit / Invoice)
    { id: 'bca', bank: 'BCA', accountNo: '739-082-9988', holder: 'CV AFATHARSHOP DISTRIBUTOR', active: true, type: 'public', purpose: 'Penerimaan Pembayaran Mitra' },
    { id: 'mandiri', bank: 'MANDIRI', accountNo: '133-00-2998801', holder: 'CV AFATHARSHOP DISTRIBUTOR', active: true, type: 'public', purpose: 'Penerimaan Pembayaran Mitra' },
    { id: 'bri', bank: 'BRI', accountNo: '0120-01-002998-50-2', holder: 'CV AFATHARSHOP DISTRIBUTOR', active: true, type: 'public', purpose: 'Penerimaan Pembayaran Mitra' },
    { id: 'bsi', bank: 'BSI Syariah', accountNo: '718-002-9988', holder: 'CV AFATHARSHOP DISTRIBUTOR', active: true, type: 'public', purpose: 'Penerimaan Pembayaran Mitra' },

    // Rekening Pengajuan ke Owner (Tujuan Transfer Vendor / Supplier / Produksi / Operasional)
    { id: 'pr-1', bank: 'BCA', accountNo: '522-034-1100', holder: 'PT HANA TEXTILE NUSANTARA', active: true, type: 'pengajuan', purpose: 'Supplier Kain & Bahan Baku' },
    { id: 'pr-2', bank: 'MANDIRI', accountNo: '131-00-9821733', holder: 'CV INDAH BORDIR KREASI', active: true, type: 'pengajuan', purpose: 'Vendor Jahit & Bordir Pabrik' },
    { id: 'pr-3', bank: 'BCA', accountNo: '883-019-4421', holder: 'PT LOGISTIK PRIMA CARGO', active: true, type: 'pengajuan', purpose: 'Ekspedisi Kargo Produksi' }
  ]);

  // Hanya rekening publik yang boleh tampil di checkout, cetak invoice, rincian tagihan, dan deposit mitra
  const publicBankAccounts = useMemo(
    () => (adminBankAccounts || []).filter((b) => b.type !== 'pengajuan'),
    [adminBankAccounts]
  );

  // Global Couriers (Updated strictly by Admin Finance)
  const [adminCouriers, setAdminCouriers] = useState([
    { id: 'jne', name: 'JNE Trucking (JTR)', active: true, note: 'Spesialis koli besar (10kg+)' },
    { id: 'jt', name: 'J&T Cargo', active: true, note: 'Door-to-door cargo ekonomis' },
    { id: 'dakota', name: 'Dakota Cargo', active: true, note: 'Rekomendasi luar pulau Jawa' },
    { id: 'wahana', name: 'Wahana Prestasi Logistik', active: true, note: 'Tarif hemat reguler' },
    { id: 'baraka', name: 'Baraka Sarana Tama', active: true, note: 'Rute Jawa - Sumatera' },
    { id: 'indah', name: 'Indah Logistik Cargo', active: true, note: 'Cakupan seluruh Indonesia' }
  ]);

  // Global Payment Proofs now live inside the shared PO model (orders/deposits)

  // Mitra Upload Proof -> masuk ke antrean verifikasi Finance pada order yang sama
  const handleUploadPayment = (paymentData) => {
    setCoreOrders((prev) => {
      if (paymentData?.serverOrder) {
        const mappedCore = projectOrderToCore(
          mapOrderToProjectOrder(paymentData.serverOrder, currentUser || {}),
          { currentUser, seedMitra: poSeed.mitra, products }
        );
        const found = prev.some(
          (o) =>
            o.invoice === mappedCore.invoice ||
            o.orderNo === mappedCore.orderNo ||
            String(o.id) === String(mappedCore.id)
        );
        return found
          ? prev.map((o) =>
              o.invoice === mappedCore.invoice ||
              o.orderNo === mappedCore.orderNo ||
              String(o.id) === String(mappedCore.id)
                ? mappedCore
                : o
            )
          : [mappedCore, ...prev];
      }
      return projectPaymentToCoreOrder(prev, paymentData);
    });
    setToast({
      show: true,
      message: `Bukti pembayaran ${paymentData.orderNo} berhasil dikirim ke Admin Finance untuk validasi mutasi.`
    });
    if (tokenStore.get()) {
      api.my.payments().then((res) => {
        if (Array.isArray(res?.data)) setMitraPayments(res.data);
      }).catch(() => {});
      api.my.notifications().then((res) => {
        if (Array.isArray(res?.data)) setNotifications(res.data.map(mapNotificationToHeader));
      }).catch(() => {});
    }
  };

  const handleDepositSubmit = (depositData) => {
    setPoDeposits((prev) => [paymentToDeposit(depositData), ...prev]);
    setToast({
      show: true,
      message: `Pengajuan deposit ${formatRupiah(depositData.nominal)} diteruskan ke antrean Finance.`
    });
    if (tokenStore.get()) {
      api.my.deposits().then((res) => {
        if (Array.isArray(res?.data)) {
          setPoDeposits(res.data.map(mapDepositToCore));
        }
      }).catch(() => {});
    }
  };

  // Mitra Membayar Tagihan menggunakan Saldo Deposit (Potong Saldo & Langsung ACC)
  const handlePayWithDeposit = ({
    orderNo,
    billTitle,
    amount,
    billType,
    depositBalance,
    serverOrder,
    paymentId
  }) => {
    const uName = String(currentUser?.name || 'Mitra').toLowerCase();
    const currentBalance =
      currentUser?.deposit_balance !== undefined && currentUser?.deposit_balance !== null
        ? Number(currentUser.deposit_balance) || 0
        : Number(String(currentUser?.balance || '').replace(/[^0-9]/g, '')) || 0;
    const nextBalance =
      depositBalance !== null && depositBalance !== undefined
        ? Math.max(0, Number(depositBalance))
        : Math.max(0, currentBalance - (Number(amount) || 0));

    setCurrentUser((prev) => (prev ? { ...prev, deposit_balance: nextBalance } : prev));
    setPoMitra((prev) =>
      prev.map((m) => {
        if (m.name.toLowerCase().includes(uName) || uName.includes(m.name.toLowerCase())) {
          return { ...m, deposit: nextBalance };
        }
        return m;
      })
    );
    setCoreOrders((prev) => {
      if (serverOrder) {
        const mappedCore = projectOrderToCore(
          mapOrderToProjectOrder(serverOrder, currentUser || {}),
          { currentUser, seedMitra: poSeed.mitra, products }
        );
        const found = prev.some(
          (o) =>
            o.invoice === mappedCore.invoice ||
            o.orderNo === mappedCore.orderNo ||
            String(o.id) === String(mappedCore.id)
        );
        return found
          ? prev.map((o) =>
              o.invoice === mappedCore.invoice ||
              o.orderNo === mappedCore.orderNo ||
              String(o.id) === String(mappedCore.id)
                ? mappedCore
                : o
            )
          : [mappedCore, ...prev];
      }
      return prev.map((order) => {
        if (order.invoice !== orderNo && !String(orderNo || '').includes(order.invoice)) return order;
        const patch = {};
        const stage = String(billType || '').toLowerCase();
        const title = String(billTitle || '').toLowerCase();
        const isDp2Stage = stage.includes('dp2') || stage.includes('cicilan') || title.includes('dp 2') || title.includes('dp2') || title.includes('cicilan');
        if (isDp2Stage) {
          patch.dp2Status = 'ACC';
          patch.dp2Bank = 'Deposit';
          patch.dp2BankAccount = 'Saldo Deposit Mitra';
          patch.dp2Note = 'Lunas otomatis via Saldo Deposit';
          patch.dp2PaidAt = new Date().toISOString().slice(0, 10);
          patch.isDp2Deposit = true;
          if (paymentId) patch.dp2PaymentId = paymentId;
        } else if (stage === 'dp' || title.includes('dp')) {
          patch.dpStatus = 'ACC';
          patch.dpBank = 'Deposit';
          patch.dpBankAccount = 'Saldo Deposit Mitra';
          patch.dpNote = 'Lunas otomatis via Saldo Deposit';
          patch.dpPaidAt = new Date().toISOString().slice(0, 10);
          patch.isDpDeposit = true;
          if (paymentId) patch.dpPaymentId = paymentId;
        } else if (stage === 'pelunasan' || title.includes('pelunasan') || title.includes('lunas')) {
          patch.pelunasanStatus = 'ACC';
          patch.pelunasanBank = 'Deposit';
          patch.pelunasanBankAccount = 'Saldo Deposit Mitra';
          patch.pelunasanNote = 'Lunas otomatis via Saldo Deposit';
          patch.pelunasanPaidAt = new Date().toISOString().slice(0, 10);
          patch.isPelunasanDeposit = true;
          if (paymentId) patch.pelunasanPaymentId = paymentId;
        } else {
          patch.ongkirStatus = 'ACC';
          patch.ongkirBank = 'Deposit';
          patch.ongkirBankAccount = 'Saldo Deposit Mitra';
          patch.ongkirNote = 'Lunas otomatis via Saldo Deposit';
          patch.ongkirPaidAt = new Date().toISOString().slice(0, 10);
          patch.isOngkirDeposit = true;
          if (paymentId) patch.ongkirPaymentId = paymentId;
        }
        return { ...order, ...patch };
      });
    });
    setPoLedger((prev) => {
      const ledgerId = paymentId ? `l-${paymentId}` : `l-${Date.now()}`;
      const stageLower = String(billType || '').toLowerCase();
      const ledgerType =
        stageLower === 'dp'
          ? 'DP'
          : stageLower.includes('cicilan') || stageLower.includes('dp2')
            ? 'Cicilan'
            : stageLower === 'ongkir'
              ? 'Ongkir'
              : 'Pelunasan';
      const entry = {
        id: ledgerId,
        backendId: paymentId ?? null,
        date: new Date().toISOString().slice(0, 10),
        type: ledgerType,
        ref: orderNo,
        mitraName: currentUser?.name || 'Mitra',
        nominal: Number(amount) || 0,
        bank: 'Deposit',
        by: currentUser?.name || 'Mitra',
        status: 'ACC',
        note: 'Lunas via Saldo Deposit'
      };
      const filtered = prev.filter(
        (x) =>
          x.id !== ledgerId &&
          !(paymentId && x.type !== 'Deposit' && Number(x.backendId) === Number(paymentId))
      );
      return [entry, ...filtered];
    });
    setToast({
      show: true,
      message: `Tagihan ${orderNo} berhasil dilunasi via Saldo Deposit!`
    });
    if (tokenStore.get()) {
      api.my.payments().then((res) => {
        if (Array.isArray(res?.data)) setMitraPayments(res.data);
      }).catch(() => {});
      api.my.deposits().then((res) => {
        if (Array.isArray(res?.data)) setPoDeposits(res.data.map(mapDepositToCore));
      }).catch(() => {});
      api.me().then((res) => {
        if (res?.data?.deposit_balance !== undefined) {
          setCurrentUser((prev) => (prev ? { ...prev, deposit_balance: res.data.deposit_balance } : prev));
        }
      }).catch(() => {});
    }
  };

  // Sinkronisasi Produk & Brand antara katalog toko dan dashboard Marketing
  const handleChangePoProducts = (nextProducts) => {
    setPoProducts(nextProducts);
    const nextStoreProducts = coreProductsToProject(nextProducts, productsRef.current);
    setProducts(nextStoreProducts);
    setSelectedProduct((prev) => {
      if (!prev) return prev;
      const targetId = prev.backendId ?? prev.id;
      if (targetId == null || targetId === '') return prev;
      const matched = nextStoreProducts.find(
        (item) =>
          String(item.id) === String(targetId) ||
          String(item.backendId ?? '') === String(targetId)
      );
      return matched || prev;
    });
    setWishlistItems((prev) =>
      prev.map((wi) => {
        const wId = wi.id || wi.product_id;
        const matched = nextStoreProducts.find(
          (item) =>
            String(item.id) === String(wId) ||
            String(item.backendId ?? '') === String(wId)
        );
        return matched
          ? { ...wi, category: matched.category || '', category_id: matched.category_id ?? null }
          : wi;
      })
    );
    setPoBatches((prev) =>
      prev.map((batch) => {
        const matched = nextProducts.find(
          (p) => String(p.title || '').trim().toLowerCase() === String(batch.title || '').trim().toLowerCase()
        );
        return matched ? { ...batch, status: matched.status === 'closed' ? 'closed' : 'open' } : batch;
      })
    );
  };

  const handleChangePoBrands = (nextBrands) => {
    setPoBrands(nextBrands);
    setBrands((prev) => coreBrandsToProject(nextBrands, prev));

    // Sinkronkan pembaruan nama brand ke katalog produk dan poProducts
    setProducts((prev) =>
      prev.map((p) => {
        const matchedBrand = nextBrands.find((b) => {
          if (b.oldName && String(p.brand || '').trim().toLowerCase() === String(b.oldName).trim().toLowerCase()) {
            return true;
          }
          if (b.backendId && (p.brand_id === b.backendId || p.backendMeta?.brandId === b.backendId)) {
            return true;
          }
          return false;
        });
        if (matchedBrand) {
          return {
            ...p,
            brand: matchedBrand.name || p.brand,
            brandId: brandIdFor(matchedBrand.name)
          };
        }
        return p;
      })
    );

    setPoProducts((prev) =>
      prev.map((p) => {
        const matchedBrand = nextBrands.find((b) => {
          if (b.oldName && String(p.brand || '').trim().toLowerCase() === String(b.oldName).trim().toLowerCase()) {
            return true;
          }
          if (b.backendId && (p.brand_id === b.backendId || p.backendMeta?.brandId === b.backendId)) {
            return true;
          }
          return false;
        });
        if (matchedBrand) {
          return {
            ...p,
            brand: matchedBrand.name || p.brand
          };
        }
        return p;
      })
    );
  };

  // Scroll to top on page change
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [currentPage, selectedProduct]);

  // Sync core auth and page state to localStorage for robust refresh resilience
  useEffect(() => {
    if (typeof window !== 'undefined') {
      if (currentPage !== 'login' && currentPage !== 'logout_success') {
        localStorage.setItem('afathar_current_page', currentPage);
      } else {
        localStorage.setItem('afathar_current_page', 'home');
      }
    }
  }, [currentPage]);

  // Clean stale login state on mount so opening link never lands on login card
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('afathar_current_page');
      if (saved === 'login' || saved === 'logout_success') {
        localStorage.setItem('afathar_current_page', 'home');
        setCurrentPage('home');
      }
    }
  }, []);

  // If already logged in, redirect away from login screen to home
  useEffect(() => {
    if (isLoggedIn && (currentPage === 'login' || currentPage === 'logout_success')) {
      setCurrentPage('home');
    }
  }, [isLoggedIn, currentPage]);

  // If an internal admin tries to navigate to checkout, redirect to dashboard
  useEffect(() => {
    if (currentPage === 'checkout' && isLoggedIn) {
      const r = String(currentUser?.roleId || currentUser?.role || activeRole?.id || '').toLowerCase();
      if (['marketing', 'purchasing', 'finance', 'owner', 'admin', 'superadmin'].includes(r)) {
        const targetDashboard =
          r === 'finance'
            ? 'finance_dashboard'
            : r === 'owner'
            ? 'owner_dashboard'
            : 'marketing_dashboard';
        setCurrentPage(targetDashboard);
        setToast({
          show: true,
          message: 'Akun Admin/Staff internal tidak melakukan checkout di etalase toko. Silakan gunakan menu Input Pesanan Manual di Dashboard Purchasing.'
        });
      }
    }
  }, [currentPage, isLoggedIn, currentUser, activeRole]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('afathar_is_logged_in', String(isLoggedIn));
      if (currentUser) {
        localStorage.setItem('afathar_current_user', JSON.stringify(currentUser));
      } else {
        localStorage.removeItem('afathar_current_user');
      }
    }
  }, [isLoggedIn, currentUser]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('afathar_active_role', JSON.stringify(activeRole));
    }
  }, [activeRole]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('afathar_mitra_active_tab', mitraActiveTab);
    }
  }, [mitraActiveTab]);

  useEffect(() => {
    if (typeof window !== 'undefined' && selectedProduct && (selectedProduct.id || selectedProduct.backendId)) {
      try {
        localStorage.setItem('afathar_selected_product_id', String(selectedProduct.backendId ?? selectedProduct.id));
        localStorage.setItem('afathar_selected_product', JSON.stringify(selectedProduct));
      } catch (e) {
        console.warn('Gagal menyimpan selectedProduct ke localStorage:', e);
      }
    }
  }, [selectedProduct]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        if (Array.isArray(checkoutItems) && checkoutItems.length > 0) {
          localStorage.setItem('afathar_checkout_items', JSON.stringify(checkoutItems));
        } else {
          localStorage.removeItem('afathar_checkout_items');
        }
      } catch {
        /* ignore */
      }
    }
  }, [checkoutItems]);

  const productsRef = useRef(products);
  productsRef.current = products;

  // Pulihkan sesi JWT yang masih aktif saat halaman di-refresh atau login berubah
  useEffect(() => {
    const token = sessionToken || tokenStore.get();
    if (!token) return undefined;

    let cancelled = false;

    api
      .me()
      .then((response) => {
        if (cancelled) return;
        const mapped = mapApiUser(response?.data);
        if (!mapped) return;
        const role = ROLES.find((item) => item.id === mapped.roleId) || ROLES[0];

        setIsLoggedIn(true);
        setActiveRole(role);
        setCurrentUser((prev) => ({ ...(prev || {}), ...mapped, role: role.name, roleId: role.id }));
      })
      .catch((error) => {
        if (cancelled) return;
        // Hanya hapus token bila server menolak (401 / akun dinonaktifkan); gangguan jaringan sesaat
        // tidak boleh memutus sesi pengguna.
        if (error?.status === 401 || error?.payload?.code === 'ACCOUNT_INACTIVE') {
          tokenStore.clear();
          setSessionToken(null);
          setIsLoggedIn(false);
          setCurrentUser(null);
          if (typeof window !== 'undefined') {
            localStorage.setItem('afathar_is_logged_in', 'false');
            localStorage.removeItem('afathar_current_user');
          }
          if (error?.payload?.code === 'ACCOUNT_INACTIVE') {
            setToast({
              show: true,
              message: error?.message || 'Akun Anda telah dinonaktifkan.'
            });
          }
        }
      });

    return () => {
      cancelled = true;
    };
  }, [sessionToken]);

  // Akhiri sesi lokal otomatis bila token JWT kedaluwarsa (HTTP 401) atau akun dinonaktifkan saat tab terbuka
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleUnauthorized = (event) => {
      tokenStore.clear();
      setSessionToken(null);
      setIsLoggedIn(false);
      setCurrentUser(null);
      localStorage.setItem('afathar_is_logged_in', 'false');
      localStorage.removeItem('afathar_current_user');
      if (event?.detail?.code === 'ACCOUNT_INACTIVE') {
        setToast({
          show: true,
          message: event.detail.message || 'Akun Anda telah dinonaktifkan.'
        });
      }
    };
    window.addEventListener('afathar:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('afathar:unauthorized', handleUnauthorized);
  }, []);

  // Sinkronisasi katalog, brand, kategori, kurir, dan rekening dari backend Laravel
  useEffect(() => {
    let cancelled = false;

    const syncCatalog = async () => {
      try {
        // Satu permintaan snapshot katalog; server dev PHP hanya satu worker.
        const response = await api.catalog();
        const snapshot = response?.data || {};

        if (cancelled) return;

        const remoteProducts = mapProducts({ data: snapshot.products || [] });
        if (remoteProducts.length) {
          setProducts(remoteProducts);
          setPoProducts(projectProductsToCore(remoteProducts));
          const savedProductId =
            typeof window !== 'undefined' ? localStorage.getItem('afathar_selected_product_id') : null;
          setSelectedProduct((prev) => {
            const targetId = prev?.backendId ?? prev?.id ?? savedProductId;
            if (targetId != null && targetId !== '') {
              const matched = remoteProducts.find(
                (item) =>
                  String(item.id) === String(targetId) ||
                  String(item.backendId ?? '') === String(targetId)
              );
              if (matched) return matched;
            }
            return remoteProducts[0];
          });
        }

        const rawBrands = snapshot.brands || [];
        if (Array.isArray(rawBrands) && rawBrands.length) {
          const coreBrands = rawBrands.map(mapBrandToCore);
          setPoBrands(coreBrands);
          setBrands(coreBrandsToProject(coreBrands));
        } else {
          try {
            const brandRes = await api.brands();
            if (Array.isArray(brandRes?.data) && brandRes.data.length) {
              const coreBrands = brandRes.data.map(mapBrandToCore);
              setPoBrands(coreBrands);
              setBrands(coreBrandsToProject(coreBrands));
            }
          } catch {
            /* ignore fallback error */
          }
        }

        const rawSuppliers = snapshot.suppliers || [];
        if (Array.isArray(rawSuppliers) && rawSuppliers.length) {
          setPoSuppliers(rawSuppliers.map(mapSupplier));
        } else {
          try {
            const supRes = await api.suppliers();
            if (Array.isArray(supRes?.data) && supRes.data.length) {
              setPoSuppliers(supRes.data.map(mapSupplier));
            }
          } catch {
            /* ignore fallback error */
          }
        }

        if (Array.isArray(snapshot.categories)) {
          hasSyncedCategoriesRef.current = true;
          setPoCategories(mapCategories(snapshot.categories));
        } else {
          try {
            const catRes = await api.categories();
            if (Array.isArray(catRes?.data)) {
              hasSyncedCategoriesRef.current = true;
              setPoCategories(mapCategories(catRes.data));
            }
          } catch {
            /* ignore category fallback error */
          }
        }

        const remoteCouriers = (snapshot.couriers || []).map(mapCourier);
        if (Array.isArray(snapshot.couriers)) setAdminCouriers(remoteCouriers);

        const remoteBanks = (snapshot.bank_accounts || []).map(mapBankAccount);
        if (remoteBanks.length) setAdminBankAccounts(remoteBanks);

        const rawBatches = snapshot.batches || [];
        if (Array.isArray(rawBatches) && rawBatches.length) {
          setPoBatches(rawBatches.map(mapBatchToCore));
        } else {
          try {
            const batchRes = await api.batches();
            if (Array.isArray(batchRes?.data) && batchRes.data.length) {
              setPoBatches(batchRes.data.map(mapBatchToCore));
            }
          } catch {
            /* ignore batch load error */
          }
        }
      } catch (error) {
        if (!cancelled) {
          console.warn('Sinkronisasi katalog backend dilewati:', error?.message || error);
        }
      }
    };

    syncCatalog();

    return () => {
      cancelled = true;
    };
  }, [sessionToken]);

  // Tarik riwayat pesanan mitra dari backend setiap sesi JWT aktif + auto-sync berkala
  useEffect(() => {
    // Admin memakai endpoint manajemen; endpoint /orders hanya untuk mitra.
    const token = sessionToken || tokenStore.get();
    if (!token || currentUser?.roleId !== 'mitra') return undefined;

    let cancelled = false;

    const syncOrders = async () => {
      try {
        const response = await api.orders();
        if (cancelled) return;

        const latestProducts = productsRef.current || products;
        const projectOrders = (response?.data || []).map((order) =>
          mapOrderToProjectOrder(order, currentUser || {})
        );

        if (!projectOrders.length) {
          setCoreOrders([]);
          return;
        }

        const mappedCore = alignCoreOrdersToProducts(
          projectOrdersToCore(projectOrders, {
            currentUser,
            seedMitra: poSeed.mitra,
            products: latestProducts
          }),
          projectProductsToCore(latestProducts)
        );

        setCoreOrders(mappedCore);
      } catch (error) {
        if (!cancelled && error?.status !== 0) {
          console.warn('Gagal memuat pesanan backend:', error?.message || error);
        }
      }
    };

    syncOrders();
    const onVisible = () => {
      if (document.visibilityState === 'visible') syncOrders();
    };
    const onRefreshMitra = () => {
      syncOrders();
    };
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') syncOrders();
    }, 20000);
    window.addEventListener('focus', syncOrders);
    window.addEventListener('afathar:refresh-mitra', onRefreshMitra);
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener('focus', syncOrders);
      window.removeEventListener('afathar:refresh-mitra', onRefreshMitra);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [sessionToken, currentUser?.roleId, activeRole?.id, currentPage]);

  // Seluruh data operasional dashboard admin berasal dari tabel backend
  // (pesanan lintas mitra, pesanan terhapus, pengguna, deposit, pembayaran,
  // supplier, batch, pengajuan, notifikasi, pengaturan).
  useEffect(() => {
    const rawRole = String(currentUser?.roleId || activeRole?.id || currentUser?.role || '').toLowerCase();
    const isAdminRole =
      ['owner', 'finance', 'marketing'].some((r) => rawRole.includes(r)) ||
      ['marketing_dashboard', 'finance_dashboard', 'owner_dashboard'].includes(currentPage);
    const token = sessionToken || tokenStore.get();
    if (!token || !isAdminRole) return undefined;

    let cancelled = false;
    const options = { timeout: 25000 };

    const syncManagement = async () => {
      let snapshot = null;
      try {
        const response = await api.management.bootstrap(options);
        snapshot = response?.data || null;
      } catch (err) {
        console.warn('Bootstrap API error:', err);
        snapshot = null;
      }

      // Fallback: jika bootstrap gagal atau daftar users kosong, muat langsung dari endpoint users
      if (!snapshot || !Array.isArray(snapshot.users) || snapshot.users.length === 0) {
        try {
          const usersRes = await api.management.users(options);
          if (Array.isArray(usersRes?.data) && usersRes.data.length > 0) {
            snapshot = snapshot || {};
            snapshot.users = usersRes.data;
          }
        } catch (err) {
          console.warn('Direct users fetch error:', err);
        }
      }

      if (cancelled || !snapshot) return;

      const latestProducts = Array.isArray(snapshot.products)
        ? mapProducts({ data: snapshot.products })
        : (productsRef.current || products);

      if (Array.isArray(snapshot.products)) {
        setProducts(latestProducts);
        setPoProducts(projectProductsToCore(latestProducts));
      }

      if (Array.isArray(snapshot.orders)) {
        const projectOrders = snapshot.orders.map((order) =>
          mapOrderToProjectOrder(order, currentUser || {})
        );
        setCoreOrders(
          alignCoreOrdersToProducts(
            projectOrdersToCore(projectOrders, {
              currentUser,
              seedMitra: poSeed.mitra,
              products: latestProducts
            }),
            projectProductsToCore(latestProducts)
          )
        );
      }

      if (Array.isArray(snapshot.trashed_orders)) {
        const trashedProject = snapshot.trashed_orders.map((order) =>
          mapOrderToProjectOrder(order, currentUser || {})
        );
        setPoTrashedOrders(
          alignCoreOrdersToProducts(
            projectOrdersToCore(trashedProject, {
              currentUser,
              seedMitra: poSeed.mitra,
              products: latestProducts
            }),
            projectProductsToCore(latestProducts)
          )
        );
      }

      const remoteUsers = snapshot.users || [];
      if (Array.isArray(snapshot.users) && remoteUsers.length > 0) {
        const mitraUsers = remoteUsers
          .filter((user) => roleIdFromApiUser(user) === 'mitra')
          .map(mapUserToMitra);
        const teamUsers = remoteUsers
          .filter((user) => roleIdFromApiUser(user) !== 'mitra')
          .map(mapUserToTeam);
        setPoMitra(mitraUsers);
        setPoTeam(teamUsers);
      }

      if (Array.isArray(snapshot.deposits)) {
        const coreDeposits = snapshot.deposits.map(mapDepositToCore);
        setPoDeposits(coreDeposits);
      }

      if (Array.isArray(snapshot.payments) || Array.isArray(snapshot.deposits)) {
        const remotePayments = Array.isArray(snapshot.payments) ? snapshot.payments : [];
        const coreDeposits = Array.isArray(snapshot.deposits)
          ? snapshot.deposits.map(mapDepositToCore)
          : [];
        const depositRows = coreDeposits
          .filter((deposit) => !deposit.type || deposit.type === 'deposit')
          .map((deposit) => ({
            id: `l-${deposit.id}`,
            backendId: deposit.backendId,
            date: deposit.date,
            type: 'Deposit',
            ref: 'Deposit saldo',
            mitraName: deposit.mitraName,
            nominal: deposit.nominal,
            bank: deposit.bank,
            by: deposit.verifiedBy,
            status: deposit.status,
            note: deposit.note
          }));
        setPoLedger([...remotePayments.map(mapPaymentToLedger), ...depositRows]);
      }

      if (Array.isArray(snapshot.suppliers)) {
        setPoSuppliers(snapshot.suppliers.map(mapSupplier));
      }

      if (Array.isArray(snapshot.brands) && snapshot.brands.length) {
        const coreBrands = snapshot.brands.map(mapBrandToCore);
        setPoBrands(coreBrands);
        setBrands(coreBrandsToProject(coreBrands));
      }

      if (Array.isArray(snapshot.categories)) {
        hasSyncedCategoriesRef.current = true;
        setPoCategories(mapCategories(snapshot.categories));
      }

      if (Array.isArray(snapshot.bank_accounts) && snapshot.bank_accounts.length) {
        setAdminBankAccounts(snapshot.bank_accounts.map(mapBankAccount));
      }

      if (Array.isArray(snapshot.couriers)) {
        setAdminCouriers(snapshot.couriers.map(mapCourier));
      }

      if (Array.isArray(snapshot.batches)) {
        setPoBatches(snapshot.batches.map(mapBatchToCore));
      }

      if (Array.isArray(snapshot.payment_requests)) {
        setPoPaymentRequests(snapshot.payment_requests.map(mapPaymentRequestToCore));
      }

      if (Array.isArray(snapshot.notifications)) {
        setNotifications(snapshot.notifications.map(mapNotificationToHeader));
      }

      if (snapshot.settings) {
        setPoSettings((prev) => ({ ...prev, ...mapSettings(snapshot.settings) }));
      }
    };

    syncManagement();
    const onVisible = () => {
      if (document.visibilityState === 'visible') syncManagement();
    };
    const onRefreshManagement = () => {
      syncManagement();
    };
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') syncManagement();
    }, 20000);
    window.addEventListener('focus', syncManagement);
    window.addEventListener('afathar:refresh-management', onRefreshManagement);
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener('focus', syncManagement);
      window.removeEventListener('afathar:refresh-management', onRefreshManagement);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [sessionToken, currentUser?.roleId, activeRole?.id, currentPage]);

  // Notifikasi, deposit, pembayaran, dan buku alamat mitra mengikuti akun JWT aktif.
  useEffect(() => {
    const token = sessionToken || tokenStore.get();
    if (!token || currentUser?.roleId !== 'mitra') return undefined;

    let cancelled = false;

    const syncMitraProfile = async () => {
      try {
        const [notifResponse, depositsRes, paymentsRes, meRes] = await Promise.all([
          api.my.notifications().catch(() => null),
          api.my.deposits().catch(() => null),
          api.my.payments().catch(() => null),
          api.me().catch(() => null),
          syncAddressBookFromApi()
        ]);
        if (cancelled) return;

        if (Array.isArray(notifResponse?.data)) {
          setNotifications(notifResponse.data.map(mapNotificationToHeader));
        }

        if (Array.isArray(depositsRes?.data)) {
          setPoDeposits(depositsRes.data.map(mapDepositToCore));
        }

        if (Array.isArray(paymentsRes?.data)) {
          setMitraPayments(paymentsRes.data);
        }

        if (meRes?.data) {
          const fresh = meRes.data;
          setCurrentUser((prev) => {
            const nextId = fresh.id ?? prev?.id ?? null;
            const nextMitraId = fresh.mitra_id ?? prev?.mitraId ?? null;
            const nextLevel = fresh.level || prev?.level || '';
            const nextBalance = fresh.deposit_balance ?? prev?.deposit_balance ?? 0;
            if (
              prev &&
              prev.id === nextId &&
              prev.mitraId === nextMitraId &&
              prev.level === nextLevel &&
              prev.deposit_balance === nextBalance
            ) {
              return prev;
            }
            return {
              ...prev,
              id: nextId,
              mitraId: nextMitraId,
              level: nextLevel,
              deposit_balance: nextBalance
            };
          });
        }
      } catch (err) {
        console.warn('Gagal sinkron data mitra dari server:', err);
      }
    };

    syncMitraProfile();
    const onVisible = () => {
      if (document.visibilityState === 'visible') syncMitraProfile();
    };
    const onRefreshMitra = () => {
      syncMitraProfile();
    };
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') syncMitraProfile();
    }, 20000);
    window.addEventListener('focus', syncMitraProfile);
    window.addEventListener('afathar:refresh-mitra', onRefreshMitra);
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener('focus', syncMitraProfile);
      window.removeEventListener('afathar:refresh-mitra', onRefreshMitra);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [sessionToken, currentUser?.roleId, activeRole?.id, currentPage]);

  // Setelah login, muat ulang katalog agar harga sesuai level mitra (token terkirim)
  useEffect(() => {
    if (!sessionToken) return undefined;

    let cancelled = false;

    api
      .products()
      .then((response) => {
        if (cancelled) return;
        const remoteProducts = mapProducts(response);
        if (!remoteProducts.length) return;

        setProducts(remoteProducts);
        setPoProducts(projectProductsToCore(remoteProducts));
        const savedProductId =
          typeof window !== 'undefined' ? localStorage.getItem('afathar_selected_product_id') : null;
        setSelectedProduct((prev) => {
          const targetId = prev?.backendId ?? prev?.id ?? savedProductId;
          if (targetId != null && targetId !== '') {
            const matched = remoteProducts.find(
              (item) =>
                String(item.id) === String(targetId) ||
                String(item.backendId ?? '') === String(targetId)
            );
            if (matched) return matched;
          }
          return remoteProducts[0];
        });
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [sessionToken]);

  // Sinkronisasi keranjang belanja (Cart) dari database backend saat sesi login aktif
  useEffect(() => {
    if (!sessionToken) return undefined;

    let cancelled = false;

    api.cart
      .get()
      .then((res) => {
        if (cancelled) return;
        if (Array.isArray(res?.data)) {
          setCartItems(mapCartItems(res.data));
        }
      })
      .catch((err) => {
        console.warn('Gagal sinkron keranjang belanja dari server:', err);
      });

    return () => {
      cancelled = true;
    };
  }, [sessionToken]);

  // Sinkronisasi Wishlist dari database backend saat sesi login aktif
  useEffect(() => {
    if (!sessionToken) {
      setWishlistItems([]);
      return undefined;
    }

    let cancelled = false;

    api.wishlist
      .get()
      .then((res) => {
        if (cancelled) return;
        if (Array.isArray(res?.data)) {
          setWishlistItems(res.data);
        }
      })
      .catch((err) => {
        console.warn('Gagal sinkron wishlist dari server:', err);
      });

    return () => {
      cancelled = true;
    };
  }, [sessionToken]);

  // Filter Apply
  const handleApplyBrandSearch = () => {
    setActiveBrandKeyword(brandSearchInput.trim());
  };

  const handleGlobalSearchSubmit = () => {
    setCurrentPage('catalog');
  };

  const handleResetFilter = () => {
    setSelectedBrand('all');
    setBrandSearchInput('');
    setActiveBrandKeyword('');
    setSearchQuery('');
    setSelectedCategory('');
    setStatusFilter('all');
    setOnlySaleFilter(false);
    setSortBy('Harga Tertinggi');
  };

  const handleNavigateHome = () => {
    setCurrentPage('home');
    setOnlySaleFilter(false);
    setStatusFilter('all');
  };

  const handleNavigateCatalog = () => {
    setCurrentPage('catalog');
  };

  const handleSelectCategory = (cat) => {
    setSelectedCategory(cat);
    setCurrentPage('catalog');
  };

  const handleSelectProduct = (product) => {
    setSelectedProduct(product);
    if (typeof window !== 'undefined' && product) {
      try {
        localStorage.setItem('afathar_selected_product_id', String(product.backendId ?? product.id ?? ''));
        localStorage.setItem('afathar_selected_product', JSON.stringify(product));
      } catch {
        /* ignore */
      }
    }
    setCurrentPage('product_detail');
  };

  // Pastikan filter kategori terpilih tetap valid saat master kategori berubah
  useEffect(() => {
    if (!hasSyncedCategoriesRef.current || !selectedCategory || selectedCategory === 'Semua Kategori') {
      return;
    }
    const target = String(selectedCategory).trim().toLowerCase();
    const stillExists = storeCategories.some(
      (cat) => String(cat || '').trim().toLowerCase() === target
    );
    if (!stillExists) {
      setSelectedCategory('');
    }
  }, [storeCategories, selectedCategory]);

  // Filter & Sort Products
  const processedProducts = useMemo(() => {
    let list = [...products];

    if (selectedBrand !== 'all') {
      const targetBrandObj = (brands || []).find(
        (b) =>
          b.id === selectedBrand ||
          String(b.backendId) === String(selectedBrand) ||
          String(b.name || '').toLowerCase() === String(selectedBrand || '').toLowerCase()
      );
      const targetName = (targetBrandObj?.name || selectedBrand).trim().toLowerCase();
      const targetSlug = brandIdFor(targetName);
      const targetBackendId = targetBrandObj?.backendId;

      list = list.filter((p) => {
        if (p.brandId === selectedBrand || p.brandId === targetSlug) return true;
        if (String(p.brand || '').trim().toLowerCase() === targetName) return true;
        if (targetBackendId && (p.brand_id === targetBackendId || p.backendMeta?.brandId === targetBackendId)) return true;
        return false;
      });
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(
        (p) =>
          String(p.title || '').toLowerCase().includes(q) ||
          String(p.brand || '').toLowerCase().includes(q) ||
          String(p.category || '').toLowerCase().includes(q)
      );
    }

    if (activeBrandKeyword.trim()) {
      const q = activeBrandKeyword.toLowerCase();
      list = list.filter(
        (p) =>
          String(p.title || '').toLowerCase().includes(q) ||
          String(p.brand || '').toLowerCase().includes(q) ||
          String(p.category || '').toLowerCase().includes(q)
      );
    }

    if (selectedCategory && selectedCategory !== 'Semua Kategori') {
      const targetCat = String(selectedCategory).trim().toLowerCase();
      const matchedCatObj = (poCategories || []).find(
        (c) => String(typeof c === 'object' && c !== null ? c.name : c || '').trim().toLowerCase() === targetCat
      );
      const matchedCatId = typeof matchedCatObj === 'object' && matchedCatObj !== null ? matchedCatObj.id : null;
      list = list.filter((p) => {
        if (matchedCatId != null && p.category_id != null && Number(p.category_id) === Number(matchedCatId)) {
          return true;
        }
        return String(p.category || '').trim().toLowerCase() === targetCat;
      });
    }

    if (onlySaleFilter) {
      list = list.filter((p) => p.isSale);
    }

    if (sortBy === 'Harga Tertinggi') {
      list.sort((a, b) => b.price - a.price);
    } else if (sortBy === 'Harga Terendah') {
      list.sort((a, b) => a.price - b.price);
    } else if (sortBy === 'Diskon Terbesar') {
      list.sort((a, b) => (b.discountPercent || 0) - (a.discountPercent || 0));
    }

    return list;
  }, [products, brands, poCategories, selectedBrand, searchQuery, activeBrandKeyword, selectedCategory, onlySaleFilter, sortBy]);

  // Cart & Auth Guard Handlers
  const handleOpenCart = () => {
    if (!isLoggedIn || !tokenStore.get()) {
      setIsLoginPromptOpen(true);
      return;
    }
    setCurrentPage('cart');
  };

  const handleAddToCart = async (item) => {
    if (!isLoggedIn || !tokenStore.get()) {
      setIsLoginPromptOpen(true);
      return;
    }

    if (tokenStore.get()) {
      try {
        const payload = {
          product_variant_id: item.variantId || null,
          product_id: item.backendId || item.id || null,
          quantity: item.qty || 1,
          order_type: item.orderType || 'dp',
          model: item.selectedModel,
          size: item.selectedSize,
          color: item.selectedColor
        };
        const res = await api.cart.add(payload);
        if (res?.data && Array.isArray(res.data)) {
          setCartItems(mapCartItems(res.data));
        } else {
          setCartItems((prev) => [item, ...prev]);
        }
        setIsSuccessCartOpen(true);
      } catch (err) {
        console.warn('Gagal menyimpan cart ke server:', err);
        setToast({
          show: true,
          message: err?.message || 'Gagal menambahkan produk ke keranjang. Pastikan varian yang dipilih tersedia.'
        });
      }
      return;
    }

    setCartItems((prev) => [item, ...prev]);
    setIsSuccessCartOpen(true);
  };

  const isAdminRole = (roleOrUser) => {
    const r = String(roleOrUser?.roleId || roleOrUser?.role || roleOrUser?.id || roleOrUser || '').toLowerCase();
    return ['marketing', 'purchasing', 'finance', 'owner', 'admin', 'superadmin'].includes(r);
  };

  const handleBuyNow = (item) => {
    if (!isLoggedIn || !tokenStore.get()) {
      setIsLoginPromptOpen(true);
      return;
    }
    if (isAdminRole(currentUser) || isAdminRole(activeRole)) {
      setToast({
        show: true,
        message: 'Akun Admin/Staff internal tidak melakukan checkout di etalase toko. Silakan gunakan menu Input Pesanan Manual di Dashboard Purchasing.',
        actionLabel: 'Buka Dashboard',
        onAction: () => handleNavigateDashboard('tambah_pesanan')
      });
      return;
    }
    setCheckoutItems([item]);
    setCurrentPage('checkout');
  };

  const handleRemoveCartItem = async (indexOrItem) => {
    const targetItem =
      typeof indexOrItem === 'number'
        ? cartItems[indexOrItem]
        : indexOrItem;

    setCartItems((prev) => {
      if (typeof indexOrItem === 'number') {
        return prev.filter((_, i) => i !== indexOrItem);
      }
      return prev.filter(
        (ci) => ci.cart_item_id !== targetItem?.cart_item_id && ci.id !== targetItem?.id
      );
    });

    if (tokenStore.get() && targetItem) {
      const removeId = targetItem.cart_item_id || targetItem.id;
      if (removeId) {
        try {
          const res = await api.cart.remove(removeId);
          if (Array.isArray(res?.data)) {
            setCartItems(mapCartItems(res.data));
          }
        } catch (err) {
          console.warn('Gagal menghapus item keranjang dari server:', err);
        }
      }
    }
  };

  const handleUpdateCartItemQty = async (indexOrItem, newQty) => {
    if (newQty < 1) return;
    const targetItem =
      typeof indexOrItem === 'number'
        ? cartItems[indexOrItem]
        : indexOrItem;

    if (!targetItem) return;

    setCartItems((prev) =>
      prev.map((item, idx) => {
        const isMatch =
          typeof indexOrItem === 'number'
            ? idx === indexOrItem
            : item.cart_item_id === targetItem.cart_item_id || item.id === targetItem.id;

        if (!isMatch) return item;
        const price = Number(item.price) || 0;
        const addon = Number(item.addon) || 0;
        const total = (price + addon) * newQty;
        const dpPct = item.minDpPercent || item.dpPct || 30;
        const bookingAmount =
          item.orderType === 'full' ? total : Math.round((total * dpPct) / 100);
        const remainingAmount =
          item.orderType === 'full' ? 0 : Math.max(0, total - bookingAmount);

        return {
          ...item,
          qty: newQty,
          addonTotal: addon * newQty,
          bookingAmount,
          remainingAmount,
          subtotal: total
        };
      })
    );

    if (tokenStore.get()) {
      const updateId = targetItem.cart_item_id || targetItem.id;
      if (updateId) {
        try {
          const res = await api.cart.update(updateId, { quantity: newQty });
          if (Array.isArray(res?.data)) {
            setCartItems(mapCartItems(res.data));
          }
        } catch (err) {
          console.warn('Gagal update quantity item keranjang di server:', err);
        }
      }
    }
  };

  const handleToggleWishlist = async (product) => {
    if (!isLoggedIn || !tokenStore.get()) {
      setIsLoginPromptOpen(true);
      return;
    }

    const pId = Number(product.id || product.backendId);
    const isCurrentlyWishlisted = wishlistProductIds.includes(pId);

    // Optimistic UI update
    if (isCurrentlyWishlisted) {
      setWishlistItems((prev) => prev.filter((it) => Number(it.id || it.product_id) !== pId));
      setToast({
        show: true,
        message: `${product.title || product.name} dihapus dari Wishlist.`
      });
    } else {
      const wishItem = {
        id: pId,
        product_id: pId,
        title: product.title || product.name,
        brand: product.brand,
        price: product.price,
        image: product.image,
        category: product.category
      };
      setWishlistItems((prev) => [wishItem, ...prev]);
      setToast({
        show: true,
        message: `${product.title || product.name} berhasil disimpan ke Wishlist!`
      });
    }

    if (tokenStore.get()) {
      try {
        await api.wishlist.toggle(pId);
      } catch (err) {
        console.warn('Gagal sinkron status wishlist ke server:', err);
      }
    }
  };

  const handleRemoveWishlist = async (productId) => {
    const pId = Number(productId);
    setWishlistItems((prev) => prev.filter((it) => Number(it.id || it.product_id) !== pId));
    if (tokenStore.get()) {
      try {
        await api.wishlist.remove(pId);
      } catch (err) {
        console.warn('Gagal hapus wishlist di server:', err);
      }
    }
  };

  const handleCheckout = (items) => {
    if (!isLoggedIn || !tokenStore.get()) {
      setIsLoginPromptOpen(true);
      return;
    }
    if (isAdminRole(currentUser) || isAdminRole(activeRole)) {
      setToast({
        show: true,
        message: 'Akun Admin/Staff internal tidak melakukan checkout di etalase toko. Silakan gunakan menu Input Pesanan Manual di Dashboard Purchasing.',
        actionLabel: 'Buka Dashboard',
        onAction: () => handleNavigateDashboard('tambah_pesanan')
      });
      return;
    }
    const itemsToProcess = items && items.length > 0 ? items : cartItems;
    setCheckoutItems(itemsToProcess);
    setCurrentPage('checkout');
  };

  const handleCompleteOrder = (newOrder) => {
    // Add new order with full metadata to Global Orders
    const schemeDpPct = dpPercentFor(newOrder);
    const dpNominal = Math.round((newOrder.total || 0) * (schemeDpPct / 100));
    const enrichedOrder = {
      ...newOrder,
      mitraName: currentUser?.name || 'HENI (Bekasi)',
      mitraLevel: currentUser?.level || currentUser?.role || 'Mitra Distributor',
      mitraCity: newOrder.aturSebelumKirim ? '' : (newOrder.recipientCity || currentUser?.city || ''),
      mitraAddress: newOrder.aturSebelumKirim ? '' : (newOrder.recipientAddress || ''),
      mitraPhone: currentUser?.phone || '0812-1999-1888',
      dpPct: schemeDpPct,
      dpNominal,
      sisaTagihan: (newOrder.total || 0) - dpNominal
    };
    const coreOrder = projectOrderToCore(enrichedOrder, {
      currentUser,
      seedMitra: poSeed.mitra,
      products
    });
    setCoreOrders((prev) => [coreOrder, ...prev]);

    // Clear checked out items from cart
    setCartItems((prev) =>
      prev.filter(
        (ci) => !checkoutItems.some((coi) => coi.id === ci.id || coi.title === ci.title)
      )
    );

    // Hapus item dari database Cart backend bila checkout berhasil
    if (tokenStore.get()) {
      if (checkoutItems.length >= cartItems.length || checkoutItems.length === 0) {
        api.cart.clear().catch(() => {});
      } else {
        checkoutItems.forEach((ci) => {
          const id = ci.cart_item_id || ci.id;
          if (id) {
            api.cart.remove(id).catch(() => {});
          }
        });
      }
    }

    // Show celebration notification
    setToast({
      show: true,
      message: `Pesanan Pre-Order ${newOrder.orderNo} berhasil dibuat dan diteruskan ke Admin Marketing untuk di-ACC! Setelah di-ACC, pembayaran DP dapat dilakukan.`
    });

    // Kirim pesanan ke backend Laravel bila sesi JWT aktif
    if (tokenStore.get()) {
      api
        .createOrder(buildOrderPayload(enrichedOrder, newOrder.items || []))
        .then((response) => {
          const serverOrder = response?.data;
          if (!serverOrder) return;

          const serverCore = projectOrderToCore(
            mapOrderToProjectOrder(serverOrder, currentUser || {}),
            { currentUser, seedMitra: poSeed.mitra, products }
          );

          setCoreOrders((prev) => [
            serverCore,
            ...prev.filter((order) => order.id !== coreOrder.id && order.invoice !== coreOrder.invoice)
          ]);
          setToast({
            show: true,
            message: `Pesanan ${serverOrder.order_number} berhasil disimpan.`
          });
          // Tarik ulang keranjang dari server untuk memastikan sinkronisasi database
          api.cart.get().then((cRes) => {
            if (Array.isArray(cRes?.data)) setCartItems(mapCartItems(cRes.data));
          }).catch(() => {});
        })
        .catch((error) => {
          setToast({
            show: true,
            message: `Pesanan dibuat, namun gagal tersinkronisasi: ${
              error?.message || 'terjadi gangguan koneksi'
            }.`
          });
        });
    }

    // Navigate to Mitra Dashboard Pesanan Saya & bersihkan detail pesanan lama
    if (typeof window !== 'undefined') {
      localStorage.removeItem('afathar_mitra_selected_order_no');
    }
    setOrdersResetNonce((n) => n + 1);
    setMitraActiveTab('pesanan_saya');
    setCurrentPage('mitra_dashboard');
  };

  const handleUpdateMitraOrder = (orderKey, patch) => {
    if (!orderKey) return Promise.resolve();
    let previousCoreOrders = null;
    setCoreOrders((prev) => {
      previousCoreOrders = prev;
      return prev.map((o) => {
        const matches =
          o.invoice === orderKey ||
          o.orderNo === orderKey ||
          String(o.id) === String(orderKey) ||
          (o.invoice && String(orderKey).includes(o.invoice)) ||
          (o.orderNo && String(orderKey).includes(o.orderNo));
        if (!matches) return o;
        let updated = { ...o, ...patch };
        if (patch.stageProofPatch) {
          const sp = patch.stageProofPatch;
          const isCicilan = String(sp.stageKey || '').toLowerCase().startsWith('cicilan') || String(sp.stageKey || '').toLowerCase() === 'dp2';
          const normalizedStageStatus = sp.status === 'Lunas' ? 'ACC' : sp.status;
          if (isCicilan) {
            updated.dp2Status = normalizedStageStatus;
            if (sp.image) updated.dp2Proof = sp.image;
            if (sp.bank) updated.dp2Bank = sp.bank;
            if (sp.isDeposit) updated.isDp2Deposit = true;
          }
          const metaStages = Array.isArray(o._projectMeta?.paymentStagesDetailed)
            ? o._projectMeta.paymentStagesDetailed.map((stg) =>
                (stg.type === sp.stageKey || `stage_${stg.sequence}` === sp.stageKey)
                  ? {
                      ...stg,
                      status: sp.status,
                      proof: sp.image ?? stg.proof,
                      payment: {
                        ...(stg.payment || {}),
                        status: sp.status,
                        image: sp.image ?? stg.payment?.image ?? '',
                        bank: sp.bank ?? stg.payment?.bank ?? '',
                        date: sp.date ?? stg.payment?.date ?? ''
                      }
                    }
                  : stg
              )
            : o._projectMeta?.paymentStagesDetailed;
          updated._projectMeta = { ...(updated._projectMeta || {}), paymentStagesDetailed: metaStages };
        }
        if (patch.items) {
          const items = patch.items;
          const qty = items.reduce((s, it) => s + (Number(it.qty) || 1), 0);
          const subtotal = items.reduce(
            (s, it) => s + (Number(it.subtotal) || (Number(it.price) || 0) * (Number(it.qty) || 1)),
            0
          );
          const variant = items.map((i) => i.variant).filter(Boolean).join(' · ') || o.variant;
          const dpNominal = o.dpStatus === 'ACC' ? Number(o.dpNominal) || 0 : Math.round((subtotal * (Number(o.dpPct) || 30)) / 100);
          updated = {
            ...updated,
            qty,
            subtotal,
            variant,
            dpNominal,
            pelunasanNominal: Math.max(0, subtotal - dpNominal - (Number(o.dp2Nominal) || 0)),
            total: subtotal + (Number(o.ongkir) || 0),
            _projectMeta: { ...(updated._projectMeta || o._projectMeta || {}), items }
          };
        }
        if (patch.ekspedisi) updated.ekspedisi = patch.ekspedisi;
        return updated;
      });
    });

    // Kirim pembaruan pesanan (items, split alamat, kurir, catatan) secara permanen ke backend
    if (tokenStore.get() && !patch._skipServerSync) {
      const targetOrder = coreOrders.find(
        (o) =>
          o.invoice === orderKey ||
          o.orderNo === orderKey ||
          String(o.id) === String(orderKey) ||
          (o.invoice && String(orderKey).includes(o.invoice)) ||
          (o.orderNo && String(orderKey).includes(o.orderNo))
      );

      const targetId =
        targetOrder?.backendId ||
        targetOrder?.id ||
        orderKey;

      const payload = {};
      if (patch.items) {
        payload.items = patch.items.map((it) => ({
          product_variant_id: dbId(it.variantId || it.product_variant_id) || null,
          product_id: dbId(it.productId || it.product_id) || null,
          model: it.variation || it.model || null,
          variation: it.variation || it.model || null,
          size: it.size || null,
          color: it.color || null,
          quantity: Math.max(1, Number(it.qty) || 1),
          unit_price: Number(it.basePrice || it.price) || 0,
          fee: Number(it.fee) || 0,
          discount_nominal: Number(it.discountNominal) || 0,
          addon_nominal: Number(
            it.addonNominal ?? ((Number(it.addon) || 0) * (Math.max(1, Number(it.qty) || 1)))
          ),
          subtotal:
            Number(it.subtotal) ||
            Math.max(
              0,
              (Number(it.price) || 0) * Math.max(1, Number(it.qty) || 1) -
                (Number(it.discountNominal) || 0) +
                Number(it.addonNominal ?? ((Number(it.addon) || 0) * Math.max(1, Number(it.qty) || 1)))
            ),
          address_id: dbId(it.addressId || it.address_id) || null,
          splits: Array.isArray(it.splits) ? it.splits : []
        }));
        payload.is_split_address = patch.items.some((it) => it.splits && it.splits.length > 0);
      }
      if (patch.addressId !== undefined) payload.address_id = patch.addressId;
      if (patch.ekspedisi || patch.courier_name) payload.courier_name = patch.ekspedisi || patch.courier_name;
      if (patch.notes || patch.note) payload.notes = patch.notes || patch.note;
      if (patch.is_split_address !== undefined) payload.is_split_address = Boolean(patch.is_split_address);

      const rawRole = String(currentUser?.roleId || activeRole?.id || currentUser?.role || '').toLowerCase();
      const isAdmin = ['owner', 'finance', 'marketing'].some((r) => rawRole.includes(r));
      const updateFn = isAdmin ? api.management.updateOrder : api.updateOrder;

      if (Object.keys(payload).length > 0) {
        return updateFn(targetId, payload)
          .then((response) => {
            const serverOrder = response?.data;
            if (serverOrder) {
              const mappedCore = projectOrderToCore(
                mapOrderToProjectOrder(serverOrder, currentUser || {}),
                { currentUser, seedMitra: poSeed.mitra, products }
              );
              setCoreOrders((prev) =>
                prev.map((o) =>
                  o.invoice === mappedCore.invoice || o.orderNo === mappedCore.orderNo || String(o.id) === String(mappedCore.id)
                    ? mappedCore
                    : o
                )
              );
              if (typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('afathar:refresh-management'));
              }
            }
            return response;
          })
          .catch((err) => {
            if (previousCoreOrders) {
              setCoreOrders(previousCoreOrders);
            }
            setToast({
              show: true,
              message: err?.message || 'Gagal menyimpan pembaruan pesanan.'
            });
            throw err;
          });
      }
    }
    return Promise.resolve();
  };

  const handleUpdateAvatar = async (newAvatar, fileObj = null) => {
    let savedAvatarUrl = newAvatar || '';

    if (fileObj && tokenStore.get()) {
      try {
        const upRes = await api.uploadFile(fileObj, 'avatar');
        if (upRes?.data?.path) {
          savedAvatarUrl = mediaUrl(upRes.data.path);
        }
      } catch (err) {
        console.warn('Gagal unggah foto ke backend, menggunakan data URL:', err);
      }
    }

    setCurrentUser((prev) => {
      const updated = { ...prev, avatar: savedAvatarUrl };
      try {
        if (savedAvatarUrl) {
          localStorage.setItem('afatharshop_user_avatar', savedAvatarUrl);
        } else {
          localStorage.removeItem('afatharshop_user_avatar');
        }
      } catch (e) {
        console.warn('Gagal menyimpan ke localStorage', e);
      }
      return updated;
    });

    if (tokenStore.get()) {
      try {
        await api.updateProfile({ avatar: savedAvatarUrl });
      } catch (e) {
        console.warn('Gagal sinkron avatar ke backend:', e);
      }
    }

    setToast({
      show: true,
      message: savedAvatarUrl
        ? 'Foto profil akun berhasil diperbarui dan disinkronkan ke seluruh sistem.'
        : 'Foto profil berhasil dihapus.'
    });
  };

  const handleUpdateUser = async (updatedInfo) => {
    setCurrentUser((prev) => ({
      ...prev,
      ...updatedInfo
    }));

    if (tokenStore.get()) {
      try {
        const payload = {
          nama: updatedInfo.name || updatedInfo.nama,
          name: updatedInfo.name || updatedInfo.nama,
          email: updatedInfo.email,
          phone: updatedInfo.phone,
          city: updatedInfo.city,
          avatar: updatedInfo.avatar,
          ...(updatedInfo.gender !== undefined ? { gender: updatedInfo.gender } : {}),
          ...(updatedInfo.birth_date !== undefined || updatedInfo.birthDate !== undefined
            ? { birth_date: updatedInfo.birth_date ?? updatedInfo.birthDate }
            : {}),
          ...(updatedInfo.account_type !== undefined || updatedInfo.accountType !== undefined
            ? { account_type: updatedInfo.account_type ?? updatedInfo.accountType }
            : {}),
          ...(updatedInfo.language !== undefined ? { language: updatedInfo.language } : {})
        };
        const res = await api.updateProfile(payload);
        if (res?.data || res?.user) {
          const fresh = res.data || res.user;
          setCurrentUser((prev) => ({
            ...prev,
            ...mapApiUser(fresh),
            ...updatedInfo
          }));
        }
        setToast({
          show: true,
          message: 'Informasi profil berhasil disimpan.'
        });
        return;
      } catch (err) {
        console.warn('Gagal simpan profil ke backend:', err);
      }
    }

    setToast({
      show: true,
      message: 'Informasi profil berhasil disimpan.'
    });
  };

  const handleNavigateDashboard = (tab = 'dashboard') => {
    if (currentUser?.roleId === 'marketing') {
      if (tab && tab !== 'dashboard') {
        setPurchasingInitialTab(tab);
      }
      setCurrentPage('marketing_dashboard');
    } else if (currentUser?.roleId === 'finance') {
      setCurrentPage('finance_dashboard');
    } else if (currentUser?.roleId === 'owner') {
      setCurrentPage('owner_dashboard');
    } else {
      if (tab === 'pesanan_saya') {
        if (typeof window !== 'undefined') {
          localStorage.removeItem('afathar_mitra_selected_order_no');
        }
        setOrdersResetNonce((n) => n + 1);
      }
      setMitraActiveTab(tab);
      setCurrentPage('mitra_dashboard');
    }
  };

  const handleNotificationClick = (notif, options = {}) => {
    if (!notif) return;
    setNotifications((prev) =>
      prev.map((n) => (n.id === notif.id ? { ...n, read: true } : n))
    );
    const markRead = currentUser?.roleId === 'mitra'
      ? api.my.markNotificationsRead(notif.id)
      : api.management.markNotificationsRead(notif.id);
    markRead?.catch?.(() => {});

    if (!options?.navigate || notif.isRejected) {
      return;
    }

    if (notif.target === 'katalog') {
      setCurrentPage('catalog');
      return;
    }
    if (notif.target && currentUser?.roleId !== 'marketing' && currentUser?.roleId !== 'finance' && currentUser?.roleId !== 'owner') {
      handleNavigateDashboard(notif.target);
      return;
    }
    handleNavigateDashboard('dashboard');
  };

  const handleMarkAllNotifRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    const markRead = currentUser?.roleId === 'mitra'
      ? api.my.markNotificationsRead()
      : api.management.markNotificationsRead();
    markRead?.catch?.(() => {});
  };

  const handleLoginSuccess = (role, userData) => {
    setIsLoggedIn(true);
    setActiveRole(role);
    setSessionToken(tokenStore.get());
    const savedAvatar = getCleanStoredAvatar();
    const roleId = role?.id || 'mitra';
    const roleName = role?.name || 'Mitra Distributor';

    const userObj = {
      id: userData?.id ?? null,
      mitraId: userData?.mitraId ?? userData?.mitra_id ?? null,
      name: userData?.name || (roleId === 'mitra' ? 'Mitra' : roleName),
      role: roleName,
      roleId: roleId,
      level: userData?.level || '',
      deposit_balance: userData?.deposit_balance ?? 0,
      avatar: (userData?.avatar && !userData.avatar.includes('unsplash.com'))
        ? userData.avatar
        : savedAvatar || '',
      balance: userData?.balance || 'Rp 0',
      totalBill: userData?.totalBill || 'Rp 0',
      phone: userData?.phone || '',
      email: userData?.email || '',
      address: userData?.address || ''
    };

    setCurrentUser(userObj);
    setIsLoginPromptOpen(false);

    let targetPage = 'home';
    if (roleId === 'marketing') {
      targetPage = 'marketing_dashboard';
    } else if (roleId === 'finance') {
      targetPage = 'finance_dashboard';
    } else if (roleId === 'owner') {
      targetPage = 'owner_dashboard';
    } else {
      setMitraActiveTab('dashboard');
      targetPage = 'mitra_dashboard';
    }

    setCurrentPage(targetPage);

    if (typeof window !== 'undefined') {
      localStorage.setItem('afathar_is_logged_in', 'true');
      localStorage.setItem('afathar_current_user', JSON.stringify(userObj));
      localStorage.setItem('afathar_active_role', JSON.stringify(role));
      localStorage.setItem('afathar_current_page', targetPage);
    }

    setToast({
      show: true,
      message: `Selamat datang kembali, ${userObj.name}!`
    });

    // Sinkronkan item keranjang lokal dengan database backend
    if (cartItems.length > 0) {
      api.cart
        .sync(cartItems)
        .then((res) => {
          if (Array.isArray(res?.data)) setCartItems(mapCartItems(res.data));
        })
        .catch(() => {});
    } else {
      api.cart
        .get()
        .then((res) => {
          if (Array.isArray(res?.data)) setCartItems(mapCartItems(res.data));
        })
        .catch(() => {});
    }
  };

  const handleLogout = () => {
    setIsLoggedIn(false);
    setCurrentUser(null);
    setCartItems([]);
    setCheckoutItems([]);
    setCoreOrders([]);
    setPoTrashedOrders([]);
    setPoDeposits(poSeed.deposits);
    setPoLedger(poSeed.ledger);
    setPoPaymentRequests(poSeed.paymentRequests);
    setMitraPayments([]);
    setNotifications([]);
    setWishlistItems([]);
    setCurrentPage('logout_success');
    api.logout().catch(() => {});
    tokenStore.clear();
    setSessionToken(null);
    if (typeof window !== 'undefined') {
      localStorage.setItem('afathar_is_logged_in', 'false');
      localStorage.removeItem('afathar_current_user');
      localStorage.removeItem('afathar_checkout_items');
      localStorage.removeItem('afathar_mitra_selected_order_no');
      localStorage.setItem('afathar_current_page', 'logout_success');
    }
  };

  // FULL-PAGE AUTH VIEWS (LOGIN, REGISTER, LOGOUT SUCCESS)
  if (currentPage === 'logout_success' && !isLoggedIn) {
    return (
      <LogoutSuccessPage
        onNavigateLogin={() => setCurrentPage('login')}
        onNavigateHome={handleNavigateHome}
      />
    );
  }

  if (currentPage === 'login' && !isLoggedIn) {
    return (
      <LoginPage
        onLoginSuccess={handleLoginSuccess}
        onNavigateRegister={() => setCurrentPage('register')}
        onNavigateHome={handleNavigateHome}
      />
    );
  }

  if (currentPage === 'register') {
    return (
      <RegisterPage
        onNavigateLogin={() => setCurrentPage('login')}
        onNavigateHome={handleNavigateHome}
      />
    );
  }

  // Auth Guard: If trying to access any private dashboard or checkout without an active session, prompt to login
  const isPrivateDashboard = ['mitra_dashboard', 'marketing_dashboard', 'finance_dashboard', 'owner_dashboard'].includes(currentPage);
  const isPortalDashboard = ['marketing_dashboard', 'finance_dashboard', 'owner_dashboard'].includes(currentPage);
  if ((isPrivateDashboard || currentPage === 'checkout') && (!isLoggedIn || !tokenStore.get())) {
    return (
      <LoginPage
        onLoginSuccess={(role, userData) => {
          handleLoginSuccess(role, userData);
          if (currentPage === 'checkout') {
            setCurrentPage('checkout');
          }
        }}
        onNavigateRegister={() => setCurrentPage('register')}
        onNavigateHome={handleNavigateHome}
      />
    );
  }

  // REGULAR STORE VIEWS (HOME, CATALOG, PRODUCT DETAIL, CART)
  return (
    <div
      className={`min-h-screen flex flex-col text-stone-800 antialiased selection:bg-[#F0C973] selection:text-[#6B1416] ${
        isPortalDashboard ? 'bg-[#F5F7F6]' : 'bg-[#FFE5D4]'
      }`}
    >
      
      {/* Toast Alert Notification */}
      {toast.show && (
        <Toast
          message={toast.message}
          actionLabel={toast.actionLabel}
          onAction={toast.onAction}
          onClose={() => setToast({ show: false, message: '' })}
        />
      )}

      {/* 1. Header with White Kategori & White Search Bar */}
      <Header
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        selectedCategory={selectedCategory}
        onSelectCategory={handleSelectCategory}
        categories={storeCategories}
        cartCount={cartItems.length}
        onOpenCart={handleOpenCart}
        onOpenAuth={(mode) => {
          if (mode === 'register') {
            setCurrentPage('register');
          } else {
            setCurrentPage('login');
          }
        }}
        onNavigateHome={handleNavigateHome}
        onSearchSubmit={handleGlobalSearchSubmit}
        isLoggedIn={isLoggedIn}
        currentUser={synchronizedUser}
        onLogout={handleLogout}
        onOpenProfile={() => handleNavigateDashboard('profil')}
        onOpenOrderForm={handleNavigateCatalog}
        onOpenOrders={() => handleNavigateDashboard('pesanan_saya')}
        onNavigateDashboard={handleNavigateDashboard}
        currentPage={currentPage}
        notifications={notifications}
        onNotificationClick={handleNotificationClick}
        onMarkAllRead={handleMarkAllNotifRead}
        onOpenWishlist={() => setIsWishlistModalOpen(true)}
      />

      {/* Main Content Area */}
      <main className={`flex-1 ${['marketing_dashboard', 'finance_dashboard', 'owner_dashboard'].includes(currentPage) ? '' : 'pb-8'}`}>
        
        {/* VIEW 1: HOME PAGE (BERANDA) */}
        {currentPage === 'home' && (
          <div className="space-y-2">
            <HeroBanner
              onSelectSale={() => {
                setOnlySaleFilter(true);
                setCurrentPage('catalog');
              }}
              onSelectPreOrder={() => {
                setStatusFilter('pre_order');
                setOnlySaleFilter(false);
                setCurrentPage('catalog');
              }}
            />

            <FilterSection
              brands={brands}
              selectedBrand={selectedBrand}
              onSelectBrand={(id) => {
                setSelectedBrand(id);
                setBrandSearchInput('');
                setActiveBrandKeyword('');
              }}
              brandSearchInput={brandSearchInput}
              setBrandSearchInput={setBrandSearchInput}
              onApplyBrandSearch={handleApplyBrandSearch}
              itemsPerPage={itemsPerPage}
              setItemsPerPage={setItemsPerPage}
              sortBy={sortBy}
              setSortBy={setSortBy}
              onResetFilter={handleResetFilter}
            />

            <SaleSection
              products={processedProducts}
              selectedBrand={selectedBrand}
              onSelectProduct={handleSelectProduct}
              onViewAllSale={() => {
                setOnlySaleFilter(true);
                setCurrentPage('catalog');
              }}
              wishlistProductIds={wishlistProductIds}
              onToggleWishlist={handleToggleWishlist}
            />

            <PreOrderSection
              products={processedProducts}
              selectedBrand={selectedBrand}
              onSelectProduct={handleSelectProduct}
              onViewAllPreOrder={() => {
                setStatusFilter('pre_order');
                setOnlySaleFilter(false);
                setCurrentPage('catalog');
              }}
              onLoadMore={() => {
                setStatusFilter('all');
                setOnlySaleFilter(false);
                setCurrentPage('catalog');
              }}
              wishlistProductIds={wishlistProductIds}
              onToggleWishlist={handleToggleWishlist}
            />
          </div>
        )}

        {/* VIEW 2: DEDICATED CATALOG PAGE (HALAMAN KATALOG) */}
        {currentPage === 'catalog' && (
          <div className="space-y-3">
            <FilterSection
              brands={brands}
              selectedBrand={selectedBrand}
              onSelectBrand={(id) => {
                setSelectedBrand(id);
                setBrandSearchInput('');
                setActiveBrandKeyword('');
              }}
              brandSearchInput={brandSearchInput}
              setBrandSearchInput={setBrandSearchInput}
              onApplyBrandSearch={handleApplyBrandSearch}
              itemsPerPage={itemsPerPage}
              setItemsPerPage={setItemsPerPage}
              sortBy={sortBy}
              setSortBy={setSortBy}
              onResetFilter={handleResetFilter}
            />

            <CatalogGrid
              products={processedProducts}
              selectedBrand={selectedBrand}
              onSelectProduct={handleSelectProduct}
              statusFilter={statusFilter}
              setStatusFilter={setStatusFilter}
              onlySaleFilter={onlySaleFilter}
              setOnlySaleFilter={setOnlySaleFilter}
              onNavigateHome={handleNavigateHome}
              selectedCategory={selectedCategory}
              onSelectCategory={handleSelectCategory}
              categories={storeCategories}
              wishlistProductIds={wishlistProductIds}
              onToggleWishlist={handleToggleWishlist}
            />
          </div>
        )}

        {/* VIEW 3: DEDICATED PRODUCT DETAIL PAGE */}
        {currentPage === 'product_detail' && (
          selectedProduct ? (
            <ProductDetailPage
              product={selectedProduct}
              onNavigateHome={handleNavigateHome}
              onAddToCart={handleAddToCart}
              onBuyNow={handleBuyNow}
              isLoggedIn={isLoggedIn}
              brands={poBrands}
              mitraLevel={normalizeLevel(currentUser?.level || currentUser?.role)}
              isWishlist={wishlistProductIds.includes(Number(selectedProduct?.id))}
              onToggleWishlist={handleToggleWishlist}
            />
          ) : (
            <div className="max-w-7xl mx-auto px-4 py-12">
              <div className="bg-white rounded-2xl border border-orange-100/70 p-10 text-center text-xs text-stone-500">
                Memuat detail produk...
              </div>
            </div>
          )
        )}

        {/* VIEW 4: DEDICATED CART PAGE */}
        {currentPage === 'cart' && (
          <CartPage
            cartItems={cartItems}
            onRemoveItem={handleRemoveCartItem}
            onUpdateQty={handleUpdateCartItemQty}
            onNavigateHome={handleNavigateHome}
            onNavigateCatalog={handleNavigateCatalog}
            onCheckout={handleCheckout}
            currentUser={synchronizedUser}
            activeRole={activeRole}
            onNavigateDashboard={handleNavigateDashboard}
          />
        )}

        {/* VIEW 4.5: DEDICATED CHECKOUT PAGE */}
        {currentPage === 'checkout' && (
          <CheckoutPage
            checkoutItems={checkoutItems.length > 0 ? checkoutItems : cartItems}
            currentUser={synchronizedUser}
            onNavigateHome={handleNavigateHome}
            onNavigateCart={() => setCurrentPage('cart')}
            onCompleteOrder={handleCompleteOrder}
            adminCouriers={adminCouriers}
            adminBankAccounts={publicBankAccounts}
          />
        )}

        {/* VIEW 5: MITRA DASHBOARD */}
        {currentPage === 'mitra_dashboard' && (
          <MitraDashboard
            activeTab={mitraActiveTab}
            onSelectTab={(tab) => {
              if (tab === 'pesanan_saya') {
                if (typeof window !== 'undefined') {
                  localStorage.removeItem('afathar_mitra_selected_order_no');
                }
                setOrdersResetNonce((n) => n + 1);
              }
              setMitraActiveTab(tab);
            }}
            ordersResetNonce={ordersResetNonce}
            brands={brands}
            currentUser={synchronizedUser}
            onUpdateUser={handleUpdateUser}
            onUpdateAvatar={handleUpdateAvatar}
            onLogout={handleLogout}
            onNavigateCatalog={handleNavigateCatalog}
            onNavigateHome={handleNavigateHome}
            poBatches={poBatches}
            products={products}
            deposits={poDeposits}
            payments={mitraPayments}
            onUploadPayment={handleUploadPayment}
            onDepositSubmit={handleDepositSubmit}
            onPayWithDeposit={handlePayWithDeposit}
            orders={mitraOrders.filter((o) => {
              const uId = currentUser?.id ? `m-${currentUser.id}` : '';
              if (uId && o.mitraId) return String(o.mitraId) === uId;
              return (
                !o.mitraName ||
                o.mitraName.toUpperCase().includes((currentUser?.name || 'Mitra').toUpperCase())
              );
            })}
            adminBankAccounts={publicBankAccounts}
            adminCouriers={adminCouriers}
            onUpdateOrder={handleUpdateMitraOrder}
          />
        )}

        {/* VIEW 6: PURCHASING DASHBOARD (ACC pesanan, katalog, brand, supplier, tim) */}
        {currentPage === 'marketing_dashboard' && (
          <PurchasingDashboard
            currentUser={{ ...synchronizedUser, role: 'marketing' }}
            initialMenu={purchasingInitialTab}
            onUpdateUser={handleUpdateUser}
            onUpdateAvatar={handleUpdateAvatar}
            onNavigateStore={handleNavigateHome}
            onLogout={handleLogout}
            orders={coreOrders}
            products={poProducts}
            brands={poBrands}
            suppliers={poSuppliers}
            mitra={poMitra}
            team={poTeam}
            poBatches={poBatches}
            onChangeBatches={setPoBatches}
            paymentRequests={poPaymentRequests}
            bankAccounts={adminBankAccounts}
            couriers={couriersToCore(adminCouriers)}
            categories={poCategories}
            deposits={poDeposits}
            settings={poSettings}
            deletedOrders={poTrashedOrders}
            onChangeDeletedOrders={setPoTrashedOrders}
            onChangeOrders={setCoreOrders}
            onChangeProducts={handleChangePoProducts}
            onChangeBrands={handleChangePoBrands}
            onChangeSuppliers={setPoSuppliers}
            onChangeMitra={setPoMitra}
            onChangeTeam={setPoTeam}
            onChangePaymentRequests={setPoPaymentRequests}
            onChangeDeposits={setPoDeposits}
            onChangeSettings={setPoSettings}
            onChangeCategories={setPoCategories}
            onChangeBankAccounts={setAdminBankAccounts}
            onChangeCouriers={setAdminCouriers}
            onPrintInvoice={(order) => openInvoicePrintTab(order, publicBankAccounts)}
            serverNotifications={notifications}
            onMarkNotificationRead={(n) => handleNotificationClick(n)}
            onMarkAllNotificationsRead={handleMarkAllNotifRead}
          />
        )}

        {/* VIEW 7: FINANCE DASHBOARD (verifikasi 3 tahap, ongkir, resi, pengajuan dana) */}
        {currentPage === 'finance_dashboard' && (
          <FinanceDashboard
            currentUser={{ ...synchronizedUser, role: 'finance' }}
            onUpdateUser={handleUpdateUser}
            onUpdateAvatar={handleUpdateAvatar}
            onNavigateStore={handleNavigateHome}
            onLogout={handleLogout}
            orders={coreOrders}
            products={poProducts}
            brands={poBrands}
            mitra={poMitra}
            team={poTeam}
            deposits={poDeposits}
            paymentRequests={poPaymentRequests}
            bankAccounts={adminBankAccounts}
            couriers={couriersToCore(adminCouriers)}
            ledger={poLedger}
            settings={poSettings}
            onChangeOrders={setCoreOrders}
            onChangeMitra={setPoMitra}
            onChangeTeam={setPoTeam}
            onChangeDeposits={setPoDeposits}
            onChangePaymentRequests={setPoPaymentRequests}
            onChangeBankAccounts={setAdminBankAccounts}
            onChangeCouriers={setAdminCouriers}
            onChangeLedger={setPoLedger}
            onChangeSettings={setPoSettings}
            onPrintInvoice={(order) => openInvoicePrintTab(order, publicBankAccounts)}
            serverNotifications={notifications}
            onMarkNotificationRead={(n) => handleNotificationClick(n)}
            onMarkAllNotificationsRead={handleMarkAllNotifRead}
          />
        )}

        {/* VIEW 8: OWNER DASHBOARD (approval akhir & transfer pengajuan dana) */}
        {currentPage === 'owner_dashboard' && (
          <OwnerDashboard
            currentUser={{ ...synchronizedUser, role: 'owner' }}
            onUpdateUser={handleUpdateUser}
            onUpdateAvatar={handleUpdateAvatar}
            onNavigateStore={handleNavigateHome}
            onLogout={handleLogout}
            orders={coreOrders}
            brands={poBrands}
            mitra={poMitra}
            team={poTeam}
            deposits={poDeposits}
            paymentRequests={poPaymentRequests}
            bankAccounts={adminBankAccounts}
            couriers={couriersToCore(adminCouriers)}
            ledger={poLedger}
            settings={poSettings}
            onChangeOrders={setCoreOrders}
            onChangeMitra={setPoMitra}
            onChangeTeam={setPoTeam}
            onChangeDeposits={setPoDeposits}
            onChangePaymentRequests={setPoPaymentRequests}
            onChangeLedger={setPoLedger}
            onChangeSettings={setPoSettings}
            onPrintInvoice={(order) => openInvoicePrintTab(order, publicBankAccounts)}
            serverNotifications={notifications}
            onMarkNotificationRead={(n) => handleNotificationClick(n)}
            onMarkAllNotificationsRead={handleMarkAllNotifRead}
          />
        )}

        </main>

      {/* Footer matching Maroon Design (hidden on dashboard portals) */}
      {!isPortalDashboard && <Footer />}

      {/* Login Prompt Modal */}
      <LoginPromptModal
        isOpen={isLoginPromptOpen}
        onClose={() => setIsLoginPromptOpen(false)}
        onLogin={() => {
          setIsLoginPromptOpen(false);
          setCurrentPage('login');
        }}
      />

      {/* Success Add To Cart Modal */}
      <SuccessAddToCartModal
        isOpen={isSuccessCartOpen}
        onClose={() => setIsSuccessCartOpen(false)}
        onViewCart={() => {
          setIsSuccessCartOpen(false);
          setCurrentPage('cart');
        }}
      />

      {/* Akun Saya & Upload Foto Profil Modal */}
      <ProfileModal
        isOpen={isProfileModalOpen}
        onClose={() => setIsProfileModalOpen(false)}
        currentUser={synchronizedUser}
        onUpdateUser={handleUpdateUser}
        onUpdateAvatar={handleUpdateAvatar}
      />

      {/* Pesanan Pre-Order Modal */}
      <OrdersModal
        isOpen={isOrdersModalOpen}
        onClose={() => setIsOrdersModalOpen(false)}
        onNavigateProduct={handleSelectProduct}
        orders={mitraOrders}
      />

      {/* Wishlist Favorit Modal */}
      <WishlistModal
        isOpen={isWishlistModalOpen}
        onClose={() => setIsWishlistModalOpen(false)}
        wishlistItems={wishlistItems}
        onSelectProduct={handleSelectProduct}
        onRemoveWishlist={handleRemoveWishlist}
        onNavigateCatalog={handleNavigateCatalog}
      />

    </div>
  );
}
