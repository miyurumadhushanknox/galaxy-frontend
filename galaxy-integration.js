/**
 * Galaxy Integration Layer
 * ========================
 * This file connects Galaxy.html to the real backend API.
 * Add these two lines to Galaxy.html <head> (AFTER Google Fonts, BEFORE </head>):
 *
 *   <script src="api.js"></script>
 *   <script src="galaxy-integration.js"></script>
 *
 * That's the ONLY change needed in Galaxy.html.
 */
function showBlockedPage(bizName) {
  document.getElementById('app-shell').innerHTML = '';
  document.getElementById('login-screen').style.display = '';
  document.querySelector('.login-box').innerHTML = `
    <div style="text-align:center;padding:8px 0 24px">
      <div style="font-size:52px;margin-bottom:16px">🔒</div>
      <div style="font-size:24px;font-weight:800;color:#fff;letter-spacing:-0.5px;margin-bottom:6px">Account Blocked</div>
      <div style="font-size:13px;color:rgba(255,255,255,0.45);font-weight:500;margin-bottom:20px;letter-spacing:0.3px;text-transform:uppercase">${bizName||''}</div>
      <div style="background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.1);border-radius:12px;padding:16px 20px;margin-bottom:20px;text-align:center">
        <p style="color:rgba(255,255,255,0.8);font-size:14px;margin:0 0 8px;font-weight:600">Your account has been temporarily suspended.</p>
        <p style="color:rgba(255,255,255,0.5);font-size:13px;margin:0;line-height:1.6">Please clear any outstanding payments or renew your subscription to regain access.</p>
      </div>
      <div style="background:rgba(224,90,43,0.15);border:1px solid rgba(224,90,43,0.35);border-radius:12px;padding:14px 16px;color:#ff7a4d;font-weight:600;font-size:14px">
        📞 Contact us: 075 273 1474
      </div>
    </div>`;
}
const _originalFetch = window.fetch;
const _fetchCache = {};
window.fetch = async function(...args) {
  const url = typeof args[0] === 'string' ? args[0] : ((args[0] && args[0].url) || '');
  const method = ((args[1] && args[1].method) || 'GET').toUpperCase();
  const cacheable = method === 'GET' && /\/api\/auth\/(me|invoices|setup-fee)(\?|$)/.test(url);
  const key = url + '|' + (localStorage.getItem('galaxy_token') || '');
  if (cacheable && _fetchCache[key] && Date.now() - _fetchCache[key].t < 10000) {
    const cached = await _fetchCache[key].p;
    return cached.clone();
  }
  const pending = _originalFetch(...args);
  if (cacheable) {
    _fetchCache[key] = { t: Date.now(), p: pending };
    pending.then(r => { if (!r.ok) delete _fetchCache[key]; }).catch(() => { delete _fetchCache[key]; });
  }
  const response = await pending;
  if (response.status === 403) {
    const clone = response.clone();
    const data = await clone.json().catch(() => ({}));
    if (data.error === 'Account is inactive.') {
      showBlockedPage(data.name || '');
    }
  }
  return cacheable ? response.clone() : response;
};

(function () {
  'use strict';
  // Immediate block check on page load
(async function checkBlockOnLoad() {
  const token = localStorage.getItem('galaxy_token');
  if (!token) return;
  try {
    const meRes = await fetch('https://api.galaxylive.lk/api/auth/me', {
      headers: { 'Authorization': 'Bearer ' + token }
    });
    if (meRes.status === 403) { const d=await meRes.json(); showBlockedPage(d.business?.name||d.name||''); }
  } catch(e) {}
})();

  const API = window.GalaxyAPI;

  // Fix billing page to show correct plan from DB
  window.addEventListener('load', function() {
    var _orig = window.renderBillingPage;
    if (typeof _orig !== 'function') return;
    window.renderBillingPage = function() {
      _orig.apply(this, arguments);
      setTimeout(function() {
        try {
          var planMap = {'basic (yearly)':'Basic','nova (yearly)':'Nova',monthly2k:'Basic', monthly5k:'Nova', stellar:'Stellar', basic:'Basic', nova:'Nova', unlimited:'Stellar'};
          var planRank = {Basic:1, Nova:2, Stellar:3};
          var u = JSON.parse(localStorage.getItem('galaxy_user') || sessionStorage.getItem(window.SESSION_KEY || 'galaxy_user') || '{}');
          var realName = planMap[u.plan];
          if (!realName) return;
          var root = document.getElementById('billing-root');
          if (!root) return;
          root.querySelectorAll('div[style*="flex:1"]').forEach(function(card) {
            var nameDiv = card.querySelector('div[style*="font-weight:900"]');
            if (!nameDiv) return;
            var cardName = nameDiv.textContent.trim();
            var shouldBeActive = (cardName === realName);
            var headerRow = nameDiv.parentElement;
            var span = headerRow ? headerRow.querySelector('span') : null;
            var btn = card.querySelector('button');
            if (shouldBeActive) {
              if (!span) {
                var s = document.createElement('span');
                s.style.cssText = 'font-size:9px;font-weight:800;padding:2px 8px;border-radius:20px;background:#e8f0fe;color:#1a56db;letter-spacing:.05em;text-transform:uppercase';
                s.textContent = 'Active';
                if (headerRow) headerRow.appendChild(s);
              }
              if (btn) { btn.textContent = 'Active plan'; btn.disabled = true; btn.style.background = '#f0f0f6'; btn.style.color = '#9090b8'; btn.style.cursor = 'not-allowed'; }
            } else {
  if (span && span.textContent.trim() === 'Active') span.remove();
  if (btn) {
    var cardRank = planRank[cardName] || 0;
    var myRank = planRank[realName] || 0;
    if (cardRank < myRank) {
      btn.textContent = 'Current plan is higher';
      btn.disabled = true;
      btn.style.background = '#f0f0f6';
      btn.style.color = '#9090b8';
      btn.style.cursor = 'not-allowed';
    } else {
      btn.textContent = 'Upgrade to ' + cardName;
      btn.disabled = false;
      btn.style.background = 'linear-gradient(135deg,#ff5a30,#e8220e)';
      btn.style.color = '#fff';
      btn.style.cursor = 'pointer';
    }
  }
}
          });
        } catch(e) {}
      }, 50);
    };
  });
  // ══════════════════════════════════════════════════
  // 1. LOGIN — Add Business ID field & wire to real API
  // ══════════════════════════════════════════════════

  /**
   * Patch the login screen to add Business ID field and use real API
   */
  function patchLoginScreen() {
  // Business ID removed — login by username or email only
}

  /**
   * Override the fake doLogin() with a real API call
   */
  window.doLogin = async function () {
    const login    = (document.getElementById('l-user')?.value || '').trim();
    const password =  document.getElementById('l-pass')?.value || '';
    const errEl    =  document.getElementById('login-err');  

    const btn = document.querySelector('.login-box button[onclick="doLogin()"], .login-box button');
    if (btn) { btn.disabled = true; btn.textContent = 'Signing in…'; }

    try {
      const data = await API.AuthAPI.login(login, password);
      

    if (data.business && data.business.plan) {
    try {
    var _gu = JSON.parse(localStorage.getItem('galaxy_user') || 'null');
    if (_gu) { _gu.plan = data.business.plan; localStorage.setItem('galaxy_user', JSON.stringify(_gu)); }
    } catch(e) {}
    } else {
    // Fallback: fetch plan from /auth/me
    try {
    var _me = await API.AuthAPI.me();
    if (_me && _me.business && _me.business.plan) {
      var _gu2 = JSON.parse(localStorage.getItem('galaxy_user') || 'null');
      if (_gu2) { _gu2.plan = _me.business.plan; localStorage.setItem('galaxy_user', JSON.stringify(_gu2)); }
    }
    } catch(e) {}
    }

      // Map backend user to the shape Galaxy.html expects
      const biz = data.business || {};
      const user = {
      id:       data.user.id,
      name:     data.user.firstName + ' ' + data.user.lastName,
      username: data.user.username,
      role:     data.user.role,
      bizId:    data.user.businessId,
      bizName:     biz.name || data.user.firstName || '',
      bizCategory: biz.category || '',
      bizAddress:  biz.address || '',
      plan:        biz.plan || null,
      avatar_url:  data.user.avatar_url || null,
      email:       data.user.email || '',
      phone:       data.user.phone || null,
      employee_id: data.user.employee_id || null, 
      job_title: data.user.job_title || null, 
      department: data.user.department || null, 
      address: data.user.address || null, 
      date_of_birth: data.user.date_of_birth || null,
      firstName:   data.user.firstName || '',
      lastName:    data.user.lastName || '',
      };
      // Check if business is blocked
      if (data.business && (data.business.is_blocked || data.business.isBlocked)) {
      showBlockedPage(); return;
      }
      if (errEl) errEl.classList.remove('show');
      // Galaxy's built-in session + UI flow
      sessionStorage.setItem(window.SESSION_KEY || 'galaxy_user', JSON.stringify(user));
      // Fetch plan after login
      fetch('https://api.galaxylive.lk/api/auth/me', {
      headers: { 'Authorization': 'Bearer ' + GalaxyAPI.Auth.getToken() }
      }).then(function(r){ return r.json(); }).then(function(d){
      if (d && d.business && d.business.plan) {
      var _gu = JSON.parse(localStorage.getItem('galaxy_user') || 'null');
      if (_gu) { _gu.plan = d.business.plan; localStorage.setItem('galaxy_user', JSON.stringify(_gu)); }
      }
      }).catch(function(){});
      // Call showApp — try window.showApp first, fall back to direct call
      if (typeof window.showApp === 'function') {
      window.showApp(user);
      } else {
     // showApp not yet exposed; trigger it manually
     document.getElementById('login-screen').style.display = 'none';
     document.getElementById('app-shell').style.display = 'flex';
     if (typeof window.applyUser === 'function') window.applyUser(user);
     if (typeof window.applyBizName === 'function') window.applyBizName();
     if (typeof window.initApp === 'function') window.initApp();
     }
    // Load real data after login
      loadRealData();
      } catch (err) {
    if (err.isBlocked) {
      showBlockedPage();
    } else if (errEl) {

     errEl.textContent = err.message === 'Invalid credentials' ? 'Wrong username or password.' : (err.message || 'Login failed.');
     errEl.classList.add('show');
    }
      document.getElementById('l-pass').value = '';
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Sign In'; }
    }
  };

  /**
   * Override doLogout to also clear JWT
   */
  window.doLogout = function () {
    API.Auth.clear();
    sessionStorage.removeItem(window.SESSION_KEY || 'galaxy_user');
    window.currentUser = null;
    const lUser = document.getElementById('l-user');
    const lPass = document.getElementById('l-pass');
    if (lUser) lUser.value = '';
    if (lPass) lPass.value = '';
    document.getElementById('app-shell').style.display = 'none';
    document.getElementById('login-screen').style.display = 'flex';
  };

  // ══════════════════════════════════════════════════
  // 2. DATA LOADING — Replace fake arrays on initApp
  // ══════════════════════════════════════════════════

  /**
   * Load all real data from backend and replace fake arrays
   */
  async function loadRealData() {
    try {
            // Check if business is blocked
      try {
  const token = GalaxyAPI.Auth.getToken();
  if (token) {
    const meRes = await fetch('https://api.galaxylive.lk/api/auth/me', {
      headers: { 'Authorization': 'Bearer ' + token }
    });
    const meData = await meRes.json();
    if (meRes.status === 403) { showBlockedPage(); return; }
    if ((meData && meData.business && meData.business.is_blocked) || (meData && meData.isBlocked)) { showBlockedPage(); return; }
  }
} catch(e) {}

      // Load in parallel for speed
      const [warehousesRes, productsRes, ordersRes, settingsRes, usersRes, financeRes] = await Promise.allSettled([
        API.WarehousesAPI.list(),
        API.ProductsAPI.page(0, 50),
        API.OrdersAPI.list({ limit: 50 }),
        API.SettingsAPI.get(),
        API.UsersAPI.list(),
        API.FinanceAPI.list({ limit: 500 }),
      ]);

      // ── Warehouses ──
      if (warehousesRes.status === 'fulfilled' && warehousesRes.value) {
        const whList = Array.isArray(warehousesRes.value) ? warehousesRes.value : (warehousesRes.value.warehouses || []);
        window.warehouses = whList.map(w => ({
         id:       w.id,
         name:     w.name,
         location: w.location || '',
         manager:  w.manager || '',
         active:   w.is_active !== false,
         type:     w.type || 'Distribution',
         code:     w.code || '',
         capacity: w.capacity || '',
        }));
      }

      // ── Products ──
      if (productsRes.status === 'fulfilled' && productsRes.value) {
        window._productsTotal = productsRes.value.total || 0;
        window._pOffset = (productsRes.value.products || []).length;
        const prodList = (Array.isArray(productsRes.value) ? productsRes.value : (productsRes.value.products || [])).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
        window.products = prodList.map(p => {
          // Convert stock_levels array to {warehouseId: qty} map
          const stock = {};
          if (p.stock_levels) {
            p.stock_levels.forEach(sl => { stock[sl.warehouse_id] = sl.quantity; });
          }
          return {
            id:       p.id,
            name:     p.name,
            code:     p.code || p.sku || '',
            price:    p.selling_price,
            pp:       p.purchase_price,
            stock:    stock,
            low:      p.low_stock_threshold || 3,
            sold:     p.total_sold || 0,
            dt:       p.created_at ? formatDateDMY(p.created_at) : '',
            on:       p.is_active !== false,
            images:   p.images || [],
            cat:      p.category || '',
            desc:     p.description || '',
            weight:       p.weight || 0,
            warrantyValue: p.warranty_value || 0, warrantyUnit: p.warranty_unit || 'month', // warranty length + unit
            _raw:     p,
            created_at: p.created_at || '',
            creator_name: p.creator_name || null,
          };
        });
      }

      // ── Orders ──
      if (ordersRes.status === 'fulfilled' && ordersRes.value) {
        const orderList = Array.isArray(ordersRes.value) ? ordersRes.value : (ordersRes.value.orders || []);
        window.orders = orderList.map(mapApiOrder);
      }

      // ── Settings ──
      if (settingsRes.status === 'fulfilled' && settingsRes.value) {
        const s = settingsRes.value;
        var _gs = window.generalSettings;
if (!_gs) { _gs = {}; window.generalSettings = _gs; }
Object.assign(_gs, {
  currency:   s.settings?.currency   || 'LKR',
  timezone:   s.settings?.timezone   || 'Asia/Colombo',
  dateFormat: s.settings?.date_format || 'DD.MM.YYYY',
  timeFormat: s.settings?.time_format || '24hr',
  lowStockThreshold: s.settings?.low_stock_threshold || 5,
  emailAlerts: s.settings?.email_alerts !== false,
  orderAlerts: s.settings?.order_alerts !== false,
  bizName:    s.business?.name     || _gs.bizName    || '',
  bizCategory: s.business?.category || _gs.bizCategory || '',
  bizAddress: s.business?.address  || _gs.bizAddress  || '',
  bizPhone:   s.business?.phone    || _gs.bizPhone    || '',
  bizLogo:     s.business?.logo_url  || _gs.bizLogo     || '',
  deliveryMethods: (s.deliveryMethods || []).map(d => ({ id: d.id, name: d.name, price: d.price || 0, apiKey: d.api_key||null, manualPrice: d.manual_price||false, pricingMode: d.pricing_mode||'province', provincePrices: d.province_prices||{}, districtPrices: d.district_prices||{}, provinceExtra: d.province_extra||{}, districtExtra: d.district_extra||{} })),
  paymentMethods: (s.paymentMethods || []).map(m => ({ id: m.id, name: m.name, type: m.type||'manual', serviceCharge: m.service_charge || 0, payByCustomer: m.pay_by_customer || false, isActive: m.is_active !== false, config: m.config||{} })),
  discountCodes: (s.discountCodes || []).map(dc => ({ id: dc.id, code: dc.code, type: dc.type, value: dc.value, name: dc.name||'', productIds: dc.product_ids||[], is_active: dc.is_active })),
  // Processing Fee
  processingFee: parseFloat(s.settings?.processing_fee)||0,
  processingFeeType: s.settings?.processing_fee_type||'fixed',
  processingFeeEnabled: s.settings?.processing_fee_enabled === true,
  // Tax/ VAT
  taxVat: parseFloat(s.settings?.tax_vat)||0,
  taxVatType: s.settings?.tax_vat_type||'fixed',
  taxVatEnabled: s.settings?.tax_vat_enabled === true,
});

if (typeof generalSettings !== 'undefined') Object.assign(generalSettings, _gs);
window._origDeliveryMethods = JSON.parse(JSON.stringify(generalSettings.deliveryMethods || []));
        // Update biz name in sidebar/topbar
                if (typeof window.applyBizName === 'function') window.applyBizName();
    // Re-render General page now if user is already on it
if (typeof window.renderGeneralPage === 'function') {
  var activePage = document.querySelector('.page.active');
  if (activePage && activePage.id === 'page-general') {
    window.renderGeneralPage();
  }
  if (typeof window.renderBillingPage === 'function') {
  var _billingPage = document.querySelector('.page.active');
  if (_billingPage && _billingPage.id === 'page-billing') {
    window.renderBillingPage();
  }

  const _poPage = document.querySelector('.page.active');
  if (_poPage && _poPage.id === 'page-placeorder') {
  const _delEl = document.getElementById('o-delivery');
  if (_delEl) { const _delVal=_delEl.value; _delEl.innerHTML = (generalSettings.deliveryMethods||[]).map(function(d){return '<option value="'+d.id+'">'+d.name+'</option>';}).join(''); if(_delVal) _delEl.value=_delVal; }
  const _payEl = document.getElementById('o-payment');
  if (_payEl) { const _payVal=_payEl.value; _payEl.innerHTML = (generalSettings.paymentMethods||[]).filter(function(p){return !p.type||p.type==='manual'||p.isActive===true;}).map(function(p){return '<option value="'+p.id+'">'+p.name+'</option>';}).join(''); if(_payVal) _payEl.value=_payVal; }
  if (typeof calcOrder === 'function') setTimeout(function(){ if(document.getElementById('o-delivery')) document.getElementById('o-delivery').dispatchEvent(new Event('change')); calcOrder(); }, 500);
  }

  }
  
}

          }

      // ── System Users ──
      if (usersRes.status === 'fulfilled' && usersRes.value) {
        const userList = Array.isArray(usersRes.value) ? usersRes.value : (usersRes.value.users || []);
        window.systemUsers = userList.map(u => ({
          id:        u.id,
          firstName: u.first_name,
          lastName:  u.last_name,
          username:  u.username,
          email:     u.email||'',
          password:  '',  // never sent from backend
          role:      u.role,
          status:    u.status !== false,
          lastLogin: u.last_login ? (formatDateDMY(u.last_login) + ' ' + new Date(u.last_login).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })) : '—',
          commission: { on: u.commission_on||false, method: u.commission_method||'percent', percent: u.commission_percent||0, perUnit: u.commission_per_unit||0, minCapOn: u.commission_min_cap_on||false, minCap: u.commission_min_cap||0 },
        }));
        if (typeof window.renderUsersPage === 'function') {
          const usersSection = document.getElementById('page-users');
          if (usersSection && usersSection.classList.contains('active')) {
            window.renderUsersPage();
          }
        }
      
        // Auto-refresh last login / status on the Users page (every 20s while it is open)
        if (!window._usersPollOn) {
          window._usersPollOn = true;
          setInterval(async () => {
            try {
              const pg = document.getElementById('page-users');
              if (!pg || !pg.classList.contains('active') || document.hidden) return;
              const tk = localStorage.getItem('galaxy_token');
              const r = await fetch('https://api.galaxylive.lk/api/users', { headers: { 'Authorization': 'Bearer ' + tk } });
              if (!r.ok) return;
              const d = await r.json();
              const list = Array.isArray(d) ? d : (d.users || []);
              let changed = false;
              list.forEach(u => {
                const ex = (window.systemUsers || []).find(x => x.id === u.id);
                if (!ex) return;
                const ll = u.last_login ? (formatDateDMY(u.last_login) + ' ' + new Date(u.last_login).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })) : '—';
                const st = u.status !== false;
                if (ex.lastLogin !== ll || ex.status !== st) { ex.lastLogin = ll; ex.status = st; changed = true; }
              });
              if (changed && typeof window.renderUsersPage === 'function') window.renderUsersPage();
            } catch (e) {}
          }, 20000);
        }
      }

      // ── Finance ──
      if (financeRes.status === 'fulfilled' && financeRes.value) {
        const finList = Array.isArray(financeRes.value) ? financeRes.value : (financeRes.value.expenditures || []);
        window.financeExpenditures = finList.map(f => ({
          id:     f.id,
          month:  f.month,
          label:  f.label,
          amount: f.amount,
          type:   'expense',
        }));
      }



      // Load KNOX announcements & notifications into Galaxy UI
      await loadKnoxAnnouncements();

      // Sync into Galaxy's local variables and re-render all pages
      try {
        if (window.products && window.products.length) {
          products = window.products;
          if (typeof window.renderProducts === 'function') window.renderProducts();
        }
        if (window.orders && window.orders.length) {
          orders = window.orders;
        }
      } catch(e) {}

      console.log('✅ Galaxy: real data loaded');
      window._galaxyReady = true; if (typeof window.renderDashboardPage === 'function' && document.getElementById('db-loading')) window.renderDashboardPage();
    } catch (err) {
      console.error('Galaxy data load error:', err);
      API.showToast('Could not load data from server. Using offline mode.', 'error');
      window._galaxyReady = true; if (typeof window.renderDashboardPage === 'function' && document.getElementById('db-loading')) window.renderDashboardPage();
    }
  }

  // Auto-refresh dashboard when orders change
  let _dashSig = '';
  setInterval(function () {
    try {
      const root = document.getElementById('dashboard-root');
      if (!window._galaxyReady || !root || root.offsetParent === null) return;
      const o = (typeof orders !== 'undefined' && orders) ? orders : [];
      const sig = o.length + '|' + (o[0] ? (o[0].code || o[0].id) : '');
      if (_dashSig === '') { _dashSig = sig; return; }
      if (sig !== _dashSig) {
        _dashSig = sig;
        if (typeof window.renderDashboardPage === 'function') window.renderDashboardPage();
      }
    } catch (e) {}
  }, 1000);

  // Check backend for new/changed orders every 6 seconds (other phone/device)
  let _ordSig = '';
  setInterval(async function () {
    try {
      if (document.hidden) return;
      const tk = localStorage.getItem('galaxy_token');
      if (!tk) return;
      const r = await fetch('https://api.galaxylive.lk/api/orders?limit=50', { headers: { 'Authorization': 'Bearer ' + tk } });
      if (!r.ok) return;
      const res = await r.json();
      const list = Array.isArray(res) ? res : (res.orders || []);
      const sig = list.map(function (o) { return (o.code || o.id) + ':' + o.status; }).join('|');
      if (_ordSig === '') { _ordSig = sig; return; }
      if (sig === _ordSig) return;
      _ordSig = sig;
      window.orders = list.map(mapApiOrder);
      orders = window.orders;
      if (typeof window.renderOrdersPage === 'function') window.renderOrdersPage();
    } catch (e) {}
  }, 6000);

  // ══════════════════════════════════════════════════
  // 3. PATCH initApp to load real data after UI init
  // ══════════════════════════════════════════════════

  const _origInitApp = window.initApp;
  window.initApp = function () {
  if (_origInitApp) _origInitApp();
  var loader = document.getElementById('_galaxy_loader');
  if (loader) loader.style.display = 'flex';
  var _styleHideAnn = document.createElement('style');
  _styleHideAnn.textContent = '#ann-banner { display: none !important; }';
  document.head.appendChild(_styleHideAnn);
  loadRealData().finally(function() {
  var loader = document.getElementById('_galaxy_loader');
  if (loader) loader.remove();
  setTimeout(function() {
  window._galaxyReady = true;
  }, 300);
});
// Fallback: remove loader after 8 seconds no matter what
setTimeout(function() {
  var loader = document.getElementById('_galaxy_loader');
  if (loader) loader.remove();
}, 8000);
};

  // ══════════════════════════════════════════════════
  // 4. PRODUCTS — wire Add / Edit / Delete / Toggle
  // ══════════════════════════════════════════════════

  /**
   * Patch submitProduct to call real API
   */
  setTimeout(function() { window.submitProduct = async function () {
    const name = document.getElementById('f-name')?.value.trim();
    const pp   = parseFloat(document.getElementById('f-purchase')?.value) || 0;
    const sp   = parseFloat(document.getElementById('f-selling')?.value)  || 0;
    const code = document.getElementById('f-code')?.value.trim();
    const low  = parseInt(document.getElementById('f-low')?.value)  || 3;
    const desc = document.getElementById('f-desc')?.value?.trim()  || '';
    const weight = parseFloat(document.getElementById('ap-weight')?.value) || 0;
    const warrantyValue = Math.min(99, Math.max(0, parseInt(document.getElementById('ap-warranty-value')?.value) || 0)); // 0 = no warranty
    const warrantyUnit  = document.getElementById('ap-warranty-unit')?.value === 'year' ? 'year' : 'month';

    const red = [];
    if (!name) red.push('Product name is required.');
    if (!pp)   red.push('Purchase price is required.');
    if (!sp)   red.push('Selling price is required.');

    // Stock per warehouse
    const stock_levels = [];
    let totalQty = 0;
    (window.warehouses || []).forEach(w => {
      const qty = parseInt(document.getElementById('wh-' + w.id)?.value) || 0;
      if (qty > 0) stock_levels.push({ warehouse_id: w.id, quantity: qty, action: 'set' });
      totalQty += qty;
    });
    if (totalQty === 0) red.push('Total quantity is 0 — please add stock to at least one warehouse.');

    if (typeof window.showNote === 'function') window.showNote('red', red);
    if (red.length) return;

    const btn = document.querySelector('#page-addproduct button[onclick="submitProduct()"]');
    if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
    
            // Upload images to Supabase Storage
        let imageUrls = [];
        const imgFiles = window.selectedImages || [];
        if (imgFiles.length > 0) {
          const SUPABASE_URL = 'https://aiqckirrpuokgbvfndte.supabase.co';
          const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFpcWNraXJycHVva2didmZuZHRlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTA1MTQ1MTQsImV4cCI6MjEwNjA5MDUxNH0.zwMSqYmKZ6bpld7wsHr9zFH8febD0aPVgkO8mDXD-PA';
          
          const compressImage = (file) => new Promise((resolve) => {
          const img = new Image();
          const url = URL.createObjectURL(file);
            img.onload = () => {
              let w = img.width, h = img.height;
              if (w > 800 || h > 800) {
                if (w > h) { h = Math.round(h * 800 / w); w = 800; }
                else { w = Math.round(w * 800 / h); h = 800; }
              }
              const canvas = document.createElement('canvas');
              canvas.width = w; canvas.height = h;
              canvas.getContext('2d').drawImage(img, 0, 0, w, h);
              URL.revokeObjectURL(url);
              canvas.toBlob((blob) => resolve(blob), 'image/jpeg', 0.8);
            };
            img.src = url;
          });
          
          for (const file of imgFiles) {
            try {
              const ext = file.type.split('/')[1] || 'jpg';
              const fname = Date.now() + '_' + Math.random().toString(36).slice(2) + '.' + ext;
              const compressed = await compressImage(file);
              const up = await fetch(
                `${SUPABASE_URL}/storage/v1/object/product-images/${fname}`,
                { method: 'POST', headers: { 'Authorization': `Bearer ${SUPABASE_ANON_KEY}`, 'Content-Type': file.type }, body: compressed }
              );
              if (up.ok) imageUrls.push(`${SUPABASE_URL}/storage/v1/object/public/product-images/${fname}`);
            } catch(e) { console.warn('Image upload failed', e); }
          }
        }

    try {
      const payload = {
  name, sku: code, description: desc,
  purchase_price: pp, selling_price: sp,
  low_stock_threshold: low,
  warranty_value: warrantyValue, warranty_unit: warrantyUnit,
  weight,
  is_active: window.productOn !== false,
  stock_levels,
  images: imageUrls,
};

      const res = await API.ProductsAPI.create(payload);
      API.showToast('Product added!', 'success');

      // Backend returns { product: {...} } or the product object directly
      const savedProduct = res.product || res;

      // Add to local array immediately for instant UI update
      const newProd = {
       id:    savedProduct.id,
       name, code, price: sp, pp, stock: {}, weight, low, sold: 0, warrantyValue, warrantyUnit,
       dt: formatDateDMY(new Date().toISOString()), on: window.productOn !== false,
       created_at: savedProduct.created_at || new Date().toISOString(),
       images: imageUrls || [],
      };
      stock_levels.forEach(sl => { newProd.stock[sl.warehouse_id] = sl.quantity; });
      (window.products || []).unshift(newProd);

      setTimeout(() => {
        ['f-name','f-code','f-desc','f-purchase','f-selling','ap-weight','ap-warranty-value'].forEach(id => {
          const el = document.getElementById(id); if (el) el.value = '';
        });
        const fLow = document.getElementById('f-low'); if (fLow) fLow.value = '5';
        const wUnit = document.getElementById('ap-warranty-unit'); if (wUnit) wUnit.value = 'month'; // reset warranty unit
        (window.warehouses || []).forEach(w => {
          const el = document.getElementById('wh-' + w.id); if (el) el.value = '0';
        });
        images = [PLACEHOLDER]; window.selectedImages = [];
        if (typeof window.renderImages === 'function') window.renderImages();
        codeManual = false;
        if (typeof window.autoCalc    === 'function') window.autoCalc();
        if (typeof window.showNote    === 'function') window.showNote('red', []);
        window.navigate('itemstock');
      }, 1200);
    } catch (err) {
      API.showToast(err.message || 'Failed to save product.', 'error');
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Add Product'; }
    }
  }; }, 500);

  /**
   * Patch toggleOn to call real API
   */
  const _origToggleOn = window.toggleOn;
  setTimeout(function () { window.toggleOn = async function (id) {
    const p = (window.products || []).find(x => x.id === id);
    if (!p) return;
    const newStatus = !p.on;
    p.on = newStatus; // optimistic
    if (typeof window.renderProducts === 'function') window.renderProducts();
    try {
      await API.ProductsAPI.update(id, { is_active: newStatus });
    } catch (err) {
      p.on = !newStatus; // revert
      if (typeof window.renderProducts === 'function') window.renderProducts();
      API.showToast('Could not update status.', 'error');
    }
    }; }, 500);

  /**
   * Patch deleteSelected to call real API
   */
  const _origDeleteSelected = window.deleteSelected;
  window.deleteSelected = async function () {
    const sel = window.pSel;
    if (!sel || !sel.size) { API.showToast('Select rows first.', 'error'); return; }
    if (!confirm('Delete ' + sel.size + ' product(s)? This cannot be undone.')) return;

    const ids = [...sel];
    sel.clear();

    let failed = 0;
    await Promise.all(ids.map(async id => {
      try {
        await API.ProductsAPI.delete(id);
        window.products = (window.products || []).filter(p => p.id !== id);
      } catch {
        failed++;
      }
    }));

    if (typeof window.renderProducts === 'function') window.renderProducts();
    if (failed) API.showToast(failed + ' product(s) could not be deleted.', 'error');
    else API.showToast('Deleted successfully.', 'success');
  };

  // ══════════════════════════════════════════════════
  // 5. STOCK — Refill (openRefill modal save)
  // ══════════════════════════════════════════════════

  /**
   * Patch saveRefill if it exists
   */
  function patchRefill() {
    const _orig = window.saveRefill;
    if (!_orig) return;
    window.saveRefill = async function () {
      // Read values from the refill modal (original logic to collect them)
      const pid       = window._refillPid;
      const whId      = document.getElementById('rf-wh')?.value;
      const action    = document.getElementById('rf-action')?.value || 'add';
      const qty       = parseInt(document.getElementById('rf-qty')?.value)  || 0;
      const note      = document.getElementById('rf-note')?.value?.trim() || '';

      if (!pid || !whId || qty <= 0) { API.showToast('Please fill all fields.', 'error'); return; }

      try {
        await API.ProductsAPI.updateStock(pid, whId, qty, action, note);
        // Update local stock
        const p = (window.products || []).find(x => x.id === pid);
        if (p) {
          const cur = p.stock[whId] || 0;
          if (action === 'set') p.stock[whId] = qty;
          else if (action === 'add') p.stock[whId] = cur + qty;
          else if (action === 'remove') p.stock[whId] = Math.max(0, cur - qty);
        }
        document.getElementById('m-refill')?.classList.remove('open');
        if (typeof window.renderProducts === 'function') window.renderProducts();
        API.showToast('Stock updated!', 'success');
      } catch (err) {
        API.showToast(err.message || 'Stock update failed.', 'error');
      }
    };
  }

  // ══════════════════════════════════════════════════
  // 6. ORDERS — Create & Status update
  // ══════════════════════════════════════════════════

  /**
   * Patch submitOrder to call real API
   */
  const _origSubmitOrder = window.submitOrder;
  window.submitOrder = async function () {
    // Collect order data from current UI state
    const customerName    = document.getElementById('c-name')?.value.trim()    || '';
    const customerPhone   = document.getElementById('c-phone1')?.value.trim()  || '';
    const customerPhone2  = document.getElementById('c-phone2')?.value.trim()  || '';
    const customerCity    = document.getElementById('c-city')?.value.trim()    || '';
    const customerAddress = document.getElementById('c-address')?.value.trim() || '';
    const customerEmail   = document.getElementById('c-email')?.value.trim()   || '';
    const customerNote    = document.getElementById('c-note')?.value.trim()    || '';
    const deliveryId      = document.getElementById('o-delivery')?.value       || '';
    const paymentMethod   = document.getElementById('o-payment')?.value        || '';
    const discountCode    = document.getElementById('o-discount-code')?.value?.trim() || '';

    // orderItems is mirrored into window._galaxyOrderItems by patchOrderItems()
    let items = window._galaxyOrderItems || [];

    const red = [];
    var _walkIn2 = document.getElementById('walkin-toggle')?.style.background?.includes('232') || window.walkInMode;
    if (!customerName && !_walkIn2)  red.push('Customer name is required.');
    if (!customerPhone && !_walkIn2)   red.push('Phone number is required.');
    if (!customerAddress && !_walkIn2) red.push('Address is required.');
    if (!customerCity && !_walkIn2)    red.push('City is required.');
    if (!items.length)  red.push('Add at least one product to the order.');
    if (!paymentMethod) red.push('Select a payment method.');

    const noteEl = document.getElementById('order-note');
    if (red.length) {
      if (noteEl) {
        noteEl.classList.add('show');
        const li = noteEl.querySelector('ul,div');
        if (li) li.innerHTML = red.map(r => '<div>' + r + '</div>').join('');
      }
      return;
    }
    if (noteEl) noteEl.classList.remove('show');

    // Find delivery method details
    const delivMethods = window.generalSettings?.deliveryMethods || [];
    const dm = delivMethods.find(d => String(d.id) === String(deliveryId) || d.name === deliveryId);
    const deliveryName  = dm ? dm.name  : (deliveryId || 'No Delivery');
    const deliveryPrice = dm ? dm.price : 0;

    const btn = document.querySelector('#page-placeorder button[onclick="submitOrder()"]');
    if (btn) { btn.disabled = true; btn.textContent = 'Placing…'; }

    try {
      const payload = {
        customer_name:    customerName,
        customer_phone:   customerPhone,
        customer_phone2:  customerPhone2,
        customer_city:    customerCity,
        customer_address: customerAddress,
        customer_email:   customerEmail,
        note:             customerNote,
        delivery_method:  deliveryName,
        delivery_cost:    deliveryPrice,
        payment_method:   paymentMethod,
        discount_code:    discountCode || null,
        items: items.map(i => ({
          product_id: i.pid || i.id,
          quantity:   i.qty,
          unit_price: i.sp || i.price,
        })),
      };

      const res = await API.OrdersAPI.create(payload);

      // Add to local orders array for instant UI
      const newOrder = mapApiOrder(res.order || res);
      if (!window.orders) window.orders = [];
      window.orders.unshift(newOrder);
      // Sync into Galaxy's local variable so the orders page shows it
      try { orders = window.orders; } catch(e) {}

      API.showToast('Order placed! ' + (res.order?.order_code || res.order_code || ''), 'success');
      Object.keys(_fetchCache).forEach(k => delete _fetchCache[k]); if (typeof loadRealData === 'function') loadRealData();

      setTimeout(() => {
        if (typeof window.initOrder === 'function') window.initOrder();
        if (typeof window.renderOrdersPage === 'function') window.renderOrdersPage();
        Object.keys(_fetchCache).forEach(k => delete _fetchCache[k]); if (typeof loadRealData === 'function') loadRealData();
        window.navigate('manageorders');
      }, 1200);
    } catch (err) {
      API.showToast(err.message || 'Order failed.', 'error');
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Submit'; }
    }
  };

  /**
   * Patch order status updates
   */
  const _origUpdateOrderStatus = window.updateOrderStatus || window.changeOrderStatus;
  window._realUpdateOrderStatus = async function (orderId, newStatus, reason) {
    try {
      await API.OrdersAPI.updateStatus(orderId, newStatus, reason || '');
      // Update local array
      const o = (window.orders || []).find(x => x.id === orderId || x.code === orderId);
      if (o) { o.status = newStatus; if (reason) o.reason = reason; }
      if (typeof window.renderOrdersPage === 'function') window.renderOrdersPage();
      API.showToast('Order status updated.', 'success');
    } catch (err) {
      API.showToast(err.message || 'Status update failed.', 'error');
    }
  };

  // ══════════════════════════════════════════════════
  // 7. WAREHOUSES — Create / Edit / Delete
  // ══════════════════════════════════════════════════

  /**
   * Patch saveNewWarehouse
   */
  function patchWarehouses() {
    const _origSave = window.saveNewWarehouse;
    if (_origSave) {
      window.saveNewWarehouse = async function () {
        const name = document.getElementById('nw-name')?.value.trim();
        const loc  = document.getElementById('nw-loc')?.value.trim()  || '';
        if (!name) { API.showToast('Warehouse name required.', 'error'); return; }
        try {
          const manager = document.getElementById('wf-manager')?.value.trim() || '';
          const type = document.getElementById('wf-type')?.value || '';
          const capacity = parseInt(document.getElementById('wf-cap')?.value) || null;
          const res = await API.WarehousesAPI.create(name, loc, {manager, type, capacity});
          const w = res.warehouse || res;
          (window.warehouses || []).push({ id: w.id, name: w.name, location: w.location || loc, active: true });
          document.getElementById('m-addwh')?.classList.remove('open');
          if (typeof window.renderWarehousePage === 'function') window.renderWarehousePage();
          if (typeof window.buildWhFields       === 'function') window.buildWhFields();
          API.showToast('Warehouse added!', 'success');
        } catch (err) {
          API.showToast(err.message || 'Could not add warehouse.', 'error');
        }
      };
    }

    const _origEdit = window.saveEditWarehouse;
    if (_origEdit) {
      window.saveEditWarehouse = async function () {
        const wid  = window.editWhId;
        const name = document.getElementById('ef-name')?.value.trim();
        const loc  = document.getElementById('ef-loc')?.value.trim()  || '';
        const mgr  = document.getElementById('ef-mgr')?.value.trim()  || '';
        const type = document.getElementById('ef-type')?.value || 'Distribution';
        const act  = document.getElementById('ef-status-tgl')?.classList.contains('on');
        const dupCode = (window.warehouses || []).find(x => x.id !== wid && x.code && x.code.toUpperCase() === (document.getElementById('ef-code')?.value.trim().toUpperCase()));
        if (dupCode) { API.showToast('Warehouse code already exists.', 'error'); return; }
        try {
          await API.WarehousesAPI.update(wid, { name, location: loc, is_active: act, manager: mgr, type, capacity: parseInt(document.getElementById('ef-cap')?.value)||null, code: document.getElementById('ef-code')?.value.trim().toUpperCase() });
          const w = (window.warehouses || []).find(x => x.id === wid);
          if (w) { w.name = name; w.location = loc; w.manager = mgr; w.type = type; w.active = act; w.capacity = parseInt(document.getElementById('ef-cap')?.value)||null; w.code = document.getElementById('ef-code')?.value.trim().toUpperCase(); }
          document.getElementById('m-editwh')?.classList.remove('open');
          if (typeof window.renderWarehousePage === 'function') window.renderWarehousePage();
          if (typeof window.buildWhFields       === 'function') window.buildWhFields();
          API.showToast('Warehouse updated!', 'success');
        } 
        catch (err) {
          API.showToast(err.message || 'Could not update warehouse.', 'error');
        }
      };
    }
  }

  // ══════════════════════════════════════════════════
  // 8. USERS — Add / Edit / Delete
  // ══════════════════════════════════════════════════

  function patchUsers() {
    window.saveNewUser = async function () {
      const fn   = document.getElementById('nu-first')?.value.trim();
      const ln   = document.getElementById('nu-last')?.value.trim();
      const un   = document.getElementById('nu-user')?.value.trim();
      const pw   = document.getElementById('nu-pass')?.value;
      const role = document.getElementById('nu-role')?.value;
      if (!fn || !ln || !un || !pw || !role) { API.showToast('All fields required.', 'error'); return; }
      try {
        const res = await API.UsersAPI.create({ firstName: fn, lastName: ln, username: un, password: pw, role });
        const u = res.user || res;
        if (!window.systemUsers) window.systemUsers = [];
        window.systemUsers.push({ id: u.id, firstName: fn, lastName: ln, username: un, password: '', role, status: true, lastLogin: '—' });
        document.getElementById('m-adduser')?.classList.remove('open');
        if (typeof window.renderUsersPage === 'function') window.renderUsersPage();
        API.showToast('User added!', 'success');
      } catch (err) {
        API.showToast(err.message || 'Could not add user.', 'error');
      }
    };

    window.deleteUser = async function (id) {
      if (!confirm('Delete this user?')) return;
      try {
        await API.UsersAPI.delete(id);
        window.systemUsers = (window.systemUsers || []).filter(u => u.id !== id);
        if (typeof window.renderUsersPage === 'function') window.renderUsersPage();
        API.showToast('User deleted.', 'success');
      } catch (err) {
        API.showToast(err.message || 'Could not delete user.', 'error');
      }
    };

    window.toggleUserStatus = async function (id) {
      const u = (window.systemUsers || []).find(x => x.id === id);
      if (!u) return;
      const newStatus = !u.status;
      u.status = newStatus;
      if (typeof window.renderUsersPage === 'function') window.renderUsersPage();
      try {
        await API.UsersAPI.update(id, { status: newStatus });
      } catch (err) {
        u.status = !newStatus;
        if (typeof window.renderUsersPage === 'function') window.renderUsersPage();
        API.showToast('Could not update user status.', 'error');
      }
    };
  }

  // ══════════════════════════════════════════════════
  // 9. SETTINGS — Save general & business settings
  // ══════════════════════════════════════════════════

  function patchSettings() {
    const _origSave = window.saveGeneralSettings;
    if (_origSave) {
      window.saveGeneralSettings = async function () {
        // Let original collect values into generalSettings first
        // Read currency directly from dropdown before origSave
            var _currencyEl = document.getElementById('gs-currency');
            var _tzEl = document.getElementById('gs-tz');
      var _fmtEl = document.getElementById('gs-timefmt');
      var _wgs = window.generalSettings || {};
      if (_currencyEl && _currencyEl.value) _wgs.currency = _currencyEl.value;
      if (_tzEl && _tzEl.value) _wgs.timezone = _tzEl.value.replace(/\s*\(.*\)$/, '').trim();
      if (_fmtEl && _fmtEl.value) _wgs.timeFormat = _fmtEl.value;
      window.generalSettings = _wgs;
      _origSave();
       const gs = window.generalSettings || {};
        try {
          await Promise.all([
             GalaxyAPI.SettingsAPI.updateGeneral({
              currency:            gs.currency,
              timezone:            gs.timezone,
              dateFormat:           gs.dateFormat,
              timeFormat:           gs.timeFormat,
              lowStockThreshold:    gs.lowStockThreshold,
              emailAlerts:          gs.emailAlerts,
              orderAlerts:          gs.orderAlerts,
              processingFee: gs.processingFee, 
              processingFeeType: gs.processingFeeType, 
              processingFeeEnabled: gs.processingFeeEnabled, 
              taxVat: gs.taxVat, 
              taxVatType: gs.taxVatType, 
              taxVatEnabled: gs.taxVatEnabled,
            }),
            GalaxyAPI.SettingsAPI.updateBusiness({
              name:     gs.bizName,
              category: gs.bizCategory,
              address:  gs.bizAddress,
              phone:    gs.bizPhone,
            }),
          ]);
          GalaxyAPI.showToast('Settings saved!', 'success');
        } catch (err) {
          GalaxyAPI.showToast('Settings saved locally (sync failed).', 'info');
        }
      };
    }
  }

  // ══════════════════════════════════════════════════
  // 10. FINANCE — Add / Edit / Delete expenditures
  // ══════════════════════════════════════════════════

  function patchFinance() {
    const _origAdd = window.saveFinanceEntry;
    if (_origAdd) {
      window.saveFinanceEntry = async function () {
        const label  = document.getElementById('fe-label')?.value.trim();
        const amount = parseFloat(document.getElementById('fe-amount')?.value) || 0;
        const month  = document.getElementById('fe-month')?.value || window.activeFinanceMonth;
        if (!label || !amount) { API.showToast('Label and amount required.', 'error'); return; }
        try {
          const res = await API.FinanceAPI.create({ label, amount, month, type: 'expense' });
          const entry = res.expenditure || res;
          (window.financeExpenditures || []).push({ id: entry.id, month, label, amount, type: 'expense' });
          document.getElementById('m-addfinance')?.classList.remove('open');
          if (typeof window.renderFinancePage === 'function') window.renderFinancePage();
          API.showToast('Expense added!', 'success');
        } catch (err) {
          API.showToast(err.message || 'Could not add expense.', 'error');
        }
      };
    }

    const _origDel = window.deleteFinanceEntry;
    if (_origDel) {
      window.deleteFinanceEntry = async function (id) {
        try {
          await API.FinanceAPI.delete(id);
          window.financeExpenditures = (window.financeExpenditures || []).filter(f => f.id !== id);
          if (typeof window.renderFinancePage === 'function') window.renderFinancePage();
          API.showToast('Deleted.', 'success');
        } catch (err) {
          API.showToast(err.message || 'Could not delete entry.', 'error');
        }
      };
    }
  }

  // ══════════════════════════════════════════════════
  // 11. DASHBOARD — Load real stats from API
  // ══════════════════════════════════════════════════

  /**
   * After dashboard renders, also fetch live stats to overlay on top
   */
  const _origRenderDashboard = window.renderDashboardPage;
  window.renderDashboardPage = function () {
    if (_origRenderDashboard) _origRenderDashboard();
    // Async fetch live dashboard stats
    API.DashboardAPI.get().then(data => {
      if (!data) return;
      // Update the stat cards if they're rendered
      safeSetText('db-total-products',  data.stats?.totalProducts);
      safeSetText('db-low-stock',       data.stats?.lowStockCount);
      safeSetText('db-today-sales',     data.stats?.todaySales != null ? formatCurrencyLocal(data.stats.todaySales) : null);
      safeSetText('db-today-orders',    data.stats?.todayOrderCount);
      safeSetText('db-month-sales',     data.stats?.monthSales != null ? formatCurrencyLocal(data.stats.monthSales) : null);
      safeSetText('db-month-orders',    data.stats?.monthOrderCount);

      // Update alerts from real backend
      if (data.alerts && data.alerts.length) {
        window.alertsList = data.alerts.map(a => ({
          id:     a.id,
          type:   a.type,
          title:  a.title,
          detail: a.detail || '',
          time:   a.created_at ? new Date(a.created_at).toLocaleTimeString('en-LK', { hour: '2-digit', minute: '2-digit' }) : '',
          date:   a.created_at ? formatDateDMY(a.created_at) : '',
          read:   a.is_read || false,
        }));
        if (typeof window.updateAlertBadge === 'function') window.updateAlertBadge();
      }
    }).catch(() => {}); // fail silently — offline mode already has fake data
  };

  // ══════════════════════════════════════════════════
  // 12. HELPERS
  // ══════════════════════════════════════════════════

  function formatDateDMY(isoOrDate) {
    try {
      const d = new Date(isoOrDate);
      const dd = String(d.getDate()).padStart(2, '0');
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const yy = d.getFullYear();
      return dd + '.' + mm + '.' + yy;
    } catch { return '—'; }
  }

  function formatCurrencyLocal(amount) {
    const cur = window.generalSettings?.currency || 'LKR';
    return cur + ' ' + Number(amount).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function safeSetText(id, value) {
    if (value == null) return;
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  }

  /**
   * Map a backend order object to the shape Galaxy.html expects
   */
  function mapApiOrder(o) {
    return {
      id:       o.code || o.id,
      code:     o.code || ('ORD-' + String(o.id).padStart(3, '0')),
      customer: o.customer_name || '',
      phone:    o.customer_phone || '',
      phone2:   o.customer_phone2 || '',
      city:     o.customer_city || '',
      address:  o.customer_address || '',
      email:    o.customer_email || '',
      items:    (o.items || o.order_items || []).map(i => ({
      name: i.product_name || i.name || '',
      code: i.product_code || i.product_sku || i.code || '',
      qty:  i.quantity,
      pp:   i.purchase_price || i.pp || 0,
      sp:   i.selling_price || i.unit_price || i.sp || 0,
      origSp: i.product_selling_price || i.origSp || i.sp || 0,
      image: i.product_image || i.image_url || i.image || '',
      })),
      delivery: o.delivery_method
        ? o.delivery_method + (o.delivery_cost > 0 ? ' — LKR ' + o.delivery_cost : '')
        : 'No Delivery',
      payment: o.payment_method_name || o.payment_method || '',
      discount: o.discount_amount || 0,
      status:   o.status || 'processing',
      reason:   o.status_reason || '',
      date:     o.created_at ? formatDateDMY(o.created_at) : '',
      time:     o.created_at ? new Date(o.created_at).toLocaleTimeString('en-LK', { hour: '2-digit', minute: '2-digit', hour12: false }) : '',
      addedBy: (o.added_by_name || o.created_by_name || '').trim(),
      note:     o.note || '',
      _raw:     o,
    };
  }

  // Expose mapApiOrder globally (used in order status patch)
  window._mapApiOrder = mapApiOrder;

  // ══════════════════════════════════════════════════
  // 13. KNOX ANNOUNCEMENTS & NOTIFICATIONS
  //     Loads images + notifications from KNOX Client
  //     Manager and injects them into Galaxy.html
  // ══════════════════════════════════════════════════

  async function loadKnoxAnnouncements() {
    try {
      const res = await fetch('https://api.galaxylive.lk/api/knox-admin/announcements', {
        headers: { 'x-knox-admin-key': 'KNOX_Admin_Galaxy_2026_SecureKey' }
      });
      if (!res.ok) return;
      const data = await res.json();

      // ── 1. Announcement image slides ──
      const images = (data.announcements || []).filter(Boolean); // remove nulls
      if (images.length && Array.isArray(window.ANN_SLIDES)) {
        // Replace the fake slides with real ones from KNOX Client Manager
        window.ANN_SLIDES.length = 0;
        images.forEach(src => window.ANN_SLIDES.push(src));
        // Re-render slide if dashboard is already showing
        if (typeof window.annSliderRender === 'function') {
          window.annSlideIdx = 0;
          window.annSliderRender();
          window.annSliderStart();
        }
        // Hide dummy announcement banner
        var _annBanner = document.getElementById('ann-banner');
        if (_annBanner) _annBanner.style.display = 'none';
      }

      // ── 2. Notifications → Galaxy alert panel ──
      const notifications = data.notifications || [];
      if (notifications.length && Array.isArray(window.alertsList)) {
        notifications.forEach(n => {
          // Avoid duplicates
          const alreadyAdded = window.alertsList.some(a => a._knoxId === n.id);
          if (alreadyAdded) return;
          window.alertsList.unshift({
            id: (window.alertIdCtr || 100) + n.id,
            _knoxId: n.id,
            type: 'info',
            msg: `<b>${n.title}</b> — ${n.message}`,
            date: n.date || new Date().toISOString().slice(0, 10),
            read: false
          });
        });
        // Refresh the alert badge and panel
        if (typeof window.renderAlertBadge === 'function') window.renderAlertBadge();
        if (typeof window.renderAlertList === 'function') window.renderAlertList();
      }
    } catch (e) {
      // Silently fail — not critical
    }
  }

  // ══════════════════════════════════════════════════
  // 14. BOOT — run after DOM is ready
  // ══════════════════════════════════════════════════

  function patchOrderItems() {
    const _origAdd = window.addOrderItem;

    function _mirrorItem(pid, warehouseId, stocks) {
      if (!window._galaxyOrderItems) window._galaxyOrderItems = [];
      const existing = window._galaxyOrderItems.find(x => x.pid === pid);
      if (existing) {
        existing.qty = (existing.qty || 1) + 1;
        if (stocks) existing.stocks = stocks;
      } else {
        window._galaxyOrderItems.push({ pid, qty: 1, customPrice: null, warehouse_id: warehouseId || null, stocks: stocks || [] });
      }
      if (typeof window.renderOrderItems === 'function') window.renderOrderItems();
    }

    window.addOrderItem = function(pid) {
      const token = localStorage.getItem('galaxy_token');
      const baseUrl = 'https://api.galaxylive.lk';
      if (_origAdd) _origAdd(pid);
      fetch(baseUrl + '/api/warehouses/stock/' + pid, {
        headers: { 'Authorization': 'Bearer ' + token }
      }).then(function(r) { return r.json(); }).then(function(stockData) {
        const stocks = Array.isArray(stockData) ? stockData.filter(function(s) { return s.quantity > 0; }) : [];
        _mirrorItem(pid, stocks[0] ? stocks[0].warehouse_id : null, stocks);
      }).catch(function() {
        _mirrorItem(pid, null, []);
      });
    };

    const _origInit = window.initOrder;
    window.initOrder = function() {
      window._galaxyOrderItems = [];
      if (_origInit) _origInit();
    };

    // Navigate patch - show "—" on Place Order page
    const _origNavigate = window.navigate;
    window.navigate = function(page) {
      var b = document.getElementById('ann-banner'); if (b) b.style.display = 'none';
      if (page === 'dashboard') localStorage.removeItem('_galaxy_last_page'); else localStorage.setItem('_galaxy_last_page', page);
      if (_origNavigate) _origNavigate(page);
      if (page === 'placeorder') {
        setTimeout(function() {
          const idEl = document.getElementById('o-id');
          if (idEl) idEl.textContent = '—';
          var addrEl2 = document.getElementById('c-address');
          if (addrEl2) addrEl2.placeholder = 'Address *';
          var phoneEl2 = document.getElementById('c-phone1');
          if (phoneEl2) phoneEl2.placeholder = 'Phone Number 01 *';
          var _toggleEl = document.getElementById('walkin-toggle');
          if (_toggleEl && window._walkInObserver) window._walkInObserver.observe(_toggleEl, { attributes: true, attributeFilter: ['style'] });
        }, 100);
      }
    };
    window._integrationSubmitOrder = async function() {
  const customerName    = document.getElementById('c-name')?.value.trim()     || '';
  const customerPhone   = document.getElementById('c-phone1')?.value.trim()   || '';
  const customerPhone2  = document.getElementById('c-phone2')?.value.trim()   || '';
  const customerCity    = document.getElementById('c-city')?.value.trim()     || '';
  const customerAddress = document.getElementById('c-address')?.value.trim()  || '';
  const customerEmail   = document.getElementById('c-email')?.value.trim()    || '';
  const customerNote    = document.getElementById('c-note')?.value.trim()     || '';
  const deliveryId      = document.getElementById('o-delivery')?.value        || '';
  const paymentMethod   = document.getElementById('o-payment')?.value         || '';
  const discountCode    = document.getElementById('o-discount-code')?.value?.trim() || '';

  let items = window._galaxyOrderItems || window.orderItems || [];

  const red = [];
  var _walkIn = document.getElementById('walkin-toggle')?.style.background?.includes('232') || window.walkInMode;
  if (!customerName && !_walkIn)  red.push('Customer name is required.');
  if (!customerPhone && !_walkIn) red.push('Phone number is required.');
  if (!customerAddress && !_walkIn) red.push('Address is required.');
  if (!customerCity && !_walkIn)    red.push('City is required.');
  if (!items.length)  red.push('Add at least one product to the order.');
  if (!paymentMethod) red.push('Select a payment method.');

  const noteEl = document.getElementById('order-note');
  if (red.length) {
    if (noteEl) {
      noteEl.classList.add('show');
      const li = noteEl.querySelector('#order-note-items');
      if (li) li.innerHTML = red.map(r => '<div class="note-item"><div class="note-dot"></div><span>' + r + '</span></div>').join('');
    }
    return;
  }
  if (noteEl) noteEl.classList.remove('show');

  const delivMethods = window.generalSettings?.deliveryMethods || [];
  const dm = delivMethods.find(d => String(d.id) === String(deliveryId) || d.name === deliveryId);
  const deliveryName  = dm ? dm.name  : (deliveryId || 'No Delivery');
  const deliveryPrice = dm ? dm.price : 0;

  const btn = document.querySelector('#page-placeorder button[onclick="submitOrder()"]');
  if (btn) { btn.disabled = true; btn.textContent = 'Placing…'; }

  try {
    const payload = {
      walk_in: !!(window.walkInMode || document.getElementById('walkin-toggle')?.style.background?.includes('232')),
      customer_name:    customerName,
      customer_phone:   customerPhone,
      customer_phone2:  customerPhone2,
      customer_city:    customerCity,
      customer_address: customerAddress,
      customer_email:   customerEmail,
      note:             customerNote,
      delivery_method:  deliveryName,
      payment_method:   paymentMethod,
      discount_code:    discountCode || null,
      delivery_cost:    parseFloat(window._deliveryCost || 0),
      discount_amount:  parseFloat(window._discount || 0),
      processing_fee:   parseFloat(window._procFee || 0),
      tax_amount:       parseFloat(window._taxAmt || 0),
      items: items.map(i => ({
      product_id: i.pid || i.id,
      quantity:   i.qty,
      unit_price: (i.customPrice !== null && i.customPrice !== undefined) ? i.customPrice : ((window.products || []).find(p => p.id === i.pid)?.price || 0),
      warehouse_id: i.warehouse_id || null,
      })),
      items_total: parseFloat(window._itemsTotal || 0),
      payment_service_charge: parseFloat(window._paymentServiceCharge || 0),
    };

    const res = await API.OrdersAPI.create(payload);

    const newOrder = mapApiOrder(res.order || res);
    if (!window.orders) window.orders = [];
    window.orders.unshift(newOrder);
    try { orders = window.orders; } catch(e) {}

    API.showToast('Order placed! ' + (res.order?.order_code || res.order_code || ''), 'success');
    Object.keys(_fetchCache).forEach(k => delete _fetchCache[k]); if (typeof loadRealData === 'function') loadRealData();
    const orderCode = res.order?.order_code || res.order_code || '';
    const total = payload.items_total || 0;
    window._lastPayload = payload;
    const orderData = {
      ...(newOrder || res.order || res),
      items: (payload.items||[]).map(it=>({...it,name:(window.products||[]).find(p=>p.id===it.product_id)?.name||(window.products||[]).find(p=>p.id===it.product_id)?.product_name||'Item'})),
      customer_name: payload.customer_name,
      customer_phone: payload.customer_phone,
      customer_address: payload.customer_address,
      customer_city: payload.customer_city,
      delivery_method: payload.delivery_method,
      payment_method: payload.payment_method,
      discount_amount: payload.discount_amount,
      delivery_cost: payload.delivery_cost,
      items_total: payload.items_total,
      processing_fee: payload.processing_fee,
      tax_amount: payload.tax_amount,
      payment_service_charge: payload.payment_service_charge,
      customer_phone2: payload.customer_phone2,
      customer_email: payload.customer_email,
      note: payload.note,
      final_total: payload.final_total || (parseFloat(payload.items_total||0) - parseFloat(payload.discount_amount||0) + parseFloat(payload.delivery_cost||0) + parseFloat(payload.processing_fee||0) + parseFloat(payload.tax_amount||0) + parseFloat(payload.payment_service_charge||0)),
      };
showOrderSuccess(orderData, orderCode);
    if (typeof window.initOrder === 'function') window.initOrder();
  } catch (err) {
    API.showToast(err.message || 'Order failed.', 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Submit'; }
  }
};
    // Intercept submit button click before Galaxy's inline onclick runs
    document.addEventListener('click', function(e) {
      const btn = e.target.closest('button[onclick="submitOrder()"]');
      if (btn) {
        e.stopImmediatePropagation();
        e.preventDefault();
        window._integrationSubmitOrder();
      }
    }, true);

    // Patch renderOrderItems to inject warehouse buttons
    function _patchRenderOrderItems() {
      const _origRender = window.renderOrderItems;
      if (!_origRender) return false;
      window.renderOrderItems = function() {
        _origRender();
        // After Galaxy renders, inject warehouse buttons into each item row
        setTimeout(function() {
          var items = window._galaxyOrderItems || [];
          var allWarehouses = window.warehouses || [];
          // For each item, find its DOM row and inject warehouse selector
          var list = document.getElementById('order-items-list');
          if (!list) return;
          var rows = list.querySelectorAll('[data-pid]');
          // Galaxy doesn't use data-pid, so we match by order
          // Fix broken onclick handlers on Galaxy's buttons (UUID hyphens break inline JS)
          list.querySelectorAll('button[onclick*="removeOrderItem"]').forEach(function(btn) {
            var pid = (btn.getAttribute('onclick').match(/removeOrderItem\(([^)]+)\)/) || [])[1];
            if (pid) { btn.removeAttribute('onclick'); btn.addEventListener('click', function() { window.removeOrderItem(pid); }); }
          });
          list.querySelectorAll('button[onclick*="changeQty"]').forEach(function(btn) {
            var m = btn.getAttribute('onclick').match(/changeQty\(([^,]+),([^)]+)\)/);
            if (m) { var pid=m[1], delta=parseInt(m[2]); btn.removeAttribute('onclick'); btn.addEventListener('click', function() { window.changeQty(pid, delta); }); }
          });

    // Fix close (×) and +/- buttons using input onchange to get pid
list.querySelectorAll('input[onchange*="setQty"]').forEach(function(input) {
  var m = input.getAttribute('onchange').match(/setQty\("([^"]+)"/);
  if (!m) return;
  var pid = m[1];
  var row = input.closest('div[style*="border:1.5px"]') || input.parentNode.parentNode;
  // +/- buttons in same row
  row.querySelectorAll('button').forEach(function(b) {
    var t = b.textContent.trim();
    if (t === '-' || t === '\u2013' || t === '\u2212') { b.onclick = null; b.addEventListener('click', function() { window.changeQty(pid, -1); }); }
    if (t === '+') { b.onclick = null; b.addEventListener('click', function() { window.changeQty(pid, 1); }); }
  });
  // × close button (outer wrapper's first button)
  var wrapper = row.closest('div[style*="display:flex;align-items:center;gap:10px"]');
  if (wrapper) {
    var xBtn = wrapper.querySelector('button');
    if (xBtn && xBtn.textContent.trim() === '×') {
      xBtn.onclick = null;
      xBtn.addEventListener('click', function() { window.removeOrderItem(pid); });
    }
  }
});

          var galaxyItems = items;
          galaxyItems.forEach(function(mirrorItem, idx) {
            // Find the unit price row in this item's DOM — look for the Edit button
            var allDivs = list.querySelectorAll('div');
            // Find div containing "Unit price" text for this item index
            var unitPriceRows = list.querySelectorAll('div[style*="border-top"]');
            var row = unitPriceRows[idx];
            if (!row) return;
            // Remove existing warehouse row if any
            var existing = row.parentNode.querySelector('._wh-selector');
            if (existing) existing.remove();
            // Use stored stocks from mirrorItem (already fetched when item was added)
            (function(stocks) {
              if (!Array.isArray(stocks) || stocks.length === 0) return;
              var whRow = document.createElement('div');
              whRow.className = '_wh-selector';
              whRow.style.cssText = 'display:flex;align-items:center;gap:6px;margin-top:6px;flex-wrap:wrap';
              var label = document.createElement('span');
              label.style.cssText = 'font-size:11px;color:#aaa;font-weight:600';
              label.textContent = 'Warehouse';
              whRow.appendChild(label);
              stocks.forEach(function(s) {
                var wh = allWarehouses.find(function(w) { return w.id === s.warehouse_id; });
                var name = wh ? wh.name : 'Warehouse';
                var isSelected = mirrorItem.warehouse_id === s.warehouse_id;
                var btn = document.createElement('button');
                btn.style.cssText = 'padding:3px 10px;border:1.5px solid ' + (isSelected ? '#e8220e' : '#e4e4f0') + ';border-radius:7px;background:' + (isSelected ? '#e8220e' : '#f5f5fa') + ';font-size:11px;font-weight:700;cursor:pointer;color:' + (isSelected ? '#fff' : '#9090b8') + ';font-family:Plus Jakarta Sans,sans-serif';
                btn.textContent = name;
                btn.onclick = function() {
                  mirrorItem.warehouse_id = s.warehouse_id;
                  // Update button styles
                  whRow.querySelectorAll('button').forEach(function(b) {
                    b.style.borderColor = '#e4e4f0';
                    b.style.background = '#f5f5fa';
                    b.style.color = '#9090b8';
                  });
                  btn.style.borderColor = '#e8220e';
                  btn.style.background = '#e8220e';
                  btn.style.color = '#fff';
                };
                whRow.appendChild(btn);
              });
              row.parentNode.appendChild(whRow);
            })(mirrorItem.stocks || []);
          });
        }, 50);
      };
      return true;
    }

    // Try to patch renderOrderItems once available
    var _renderPatchInterval = setInterval(function() {
      if (_patchRenderOrderItems()) clearInterval(_renderPatchInterval);
    }, 300);
  }

  function boot() {
    // Patch navigate to remember last page
    const _origNav = window.navigate;
    window.navigate = function(page) {
      if (page && page !== 'login' && page !== 'dashboard') localStorage.setItem('_galaxy_last_page', page);
      if (_origNav) return _origNav(page);
    };

    patchLoginScreen();
    patchRefill();
    patchWarehouses();
    patchUsers();
    patchSettings();
    patchFinance();
    patchOrderItems();

    setTimeout(function() {
    var _origNavigate = window.navigate;
    if (_origNavigate) {
    window.navigate = function(page) {
      _origNavigate(page);
    };
    }
    }, 1000);

    // Patch phone inputs to only accept numbers
    function patchPhoneInputs() {
    document.querySelectorAll('input[placeholder*="Phone number"], input[placeholder*="phone number"], input[id*="phone"], input[id*="Phone"]').forEach(function(inp) {
      inp.setAttribute('inputmode', 'numeric');
      inp.addEventListener('input', function() {
      this.value = this.value.replace(/[^0-9+\-\s]/g, '');
    });
    });
    }
patchPhoneInputs();
setTimeout(patchPhoneInputs, 1000);

// Move Walk-in toggle to CUSTOMER DETAILS header and make fields optional
function patchWalkIn() {
  var toggle = document.getElementById('walkin-toggle');
  if (!toggle) return;
  // Find CUSTOMER DETAILS heading
  var heading = Array.from(document.querySelectorAll('div')).find(function(d) {
    return d.textContent.trim() === 'CUSTOMER DETAILS' && d.style.fontWeight >= 600;
  });
  if (!heading) return;
  // Move toggle to heading row
  var wrapper = toggle.closest('div[style*="display:flex"]') || toggle.parentNode;
  heading.parentNode.style.display = 'flex';
  heading.parentNode.style.justifyContent = 'space-between';
  heading.parentNode.style.alignItems = 'center';
  heading.parentNode.appendChild(wrapper);

  // Set initial placeholder stars
  setTimeout(function() {
  var addrEl = document.getElementById('c-address');
  if (addrEl) addrEl.placeholder = 'Address *';
  var phoneEl = document.getElementById('c-phone1');
  if (phoneEl) phoneEl.placeholder = 'Phone Number 01 *';
  }, 2000);

  // Watch walkin-toggle for style changes instead of patching the function
  window._walkInObserver = new MutationObserver(function() {
  var isWalkIn = document.getElementById('walkin-toggle')?.style.background?.includes('232');
  window.walkInMode = isWalkIn;
  var addrEl = document.getElementById('c-address');
  var phoneEl = document.getElementById('c-phone1');
  if (addrEl) addrEl.placeholder = isWalkIn ? 'Address (Optional)' : 'Address *';
  if (phoneEl) phoneEl.placeholder = isWalkIn ? 'Phone Number 01 (Optional)' : 'Phone Number 01 *';
  document.querySelectorAll('#page-placeorder input[required], #page-placeorder select[required]').forEach(function(inp) {
    if (isWalkIn) inp.removeAttribute('required');
    else inp.setAttribute('required', '');
  });
});
var _walkInToggleEl = document.getElementById('walkin-toggle');
if (_walkInToggleEl) window._walkInObserver.observe(_walkInToggleEl, { attributes: true, attributeFilter: ['style'] });
}
setTimeout(patchWalkIn, 1200);

    // If already logged in via sessionStorage (JWT still valid), load real data
    const saved = sessionStorage.getItem(window.SESSION_KEY || 'galaxy_user');

      if (saved && API.Auth.isLoggedIn()) {
  var _lastPage = localStorage.getItem('_galaxy_last_page');
  if (_lastPage) { setTimeout(function(){ if(window.navigate) window.navigate(_lastPage); }, 0); }
  document.body.style.visibility = 'visible';
  
  loadRealData().finally(function() {
        // After data loads, restore last page and re-render if needed
        if (typeof window.renderDashboardPage === 'function') setTimeout(function(){ window.renderDashboardPage(); }, 300);
        if (_lastPage) {
          var _restoreInterval = setInterval(function() {
            var navEl = document.querySelector('.nav-item[onclick*="\'' + _lastPage + '\'"]');
            if (navEl) {
              clearInterval(_restoreInterval);
              navEl.click();
              if (_lastPage === 'dashboard' && typeof window.renderDashboardPage === 'function') setTimeout(function(){ window.renderDashboardPage(); }, 100);
              if (_lastPage === 'manageorders') {
                setTimeout(function() {
                  if (typeof window.renderOrdersPage === 'function') window.renderOrdersPage();
                }, 400);
              }
            }
          }, 200);
          setTimeout(function() { clearInterval(_restoreInterval); }, 5000);
        }
      });
    }

    console.log('✅ Galaxy Integration Layer loaded');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    // DOM already ready (script loaded at bottom)
    setTimeout(boot, 0);
  }

  // ══════════════════════════════════════════════════
  // Fix: UUID product IDs break onclick='addOrderItem(uuid)'
  // Override searchItems to use data attributes instead
  // ══════════════════════════════════════════════════
  // Set immediately and also after delay to ensure it's always available
  function _installSearchItems() {
    window.searchItems = function() {
      const q = (document.getElementById('item-search-input')?.value || '').toLowerCase().trim();
      const res = document.getElementById('item-search-results');
      if (!q) { if(res) res.innerHTML = ''; return; }
      const found = (window.products || []).filter(p => p.on && (p.name.toLowerCase().includes(q) || (p.code||'').toLowerCase().includes(q))).slice(0, 6);
      if (!found.length) { res.innerHTML = "<div style='font-size:12px;color:#aaa;padding:8px;font-weight:600'>No products found</div>"; return; }

      // Store products in a lookup map keyed by index to avoid UUID in onclick
      window._searchResultMap = {};
      res.innerHTML = found.map((p, i) => {
        window._searchResultMap[i] = p.id;
        const qty = typeof tStk === 'function' ? tStk(p) : 0;
        const img = (p.images && p.images[0]) ? p.images[0] : (window.PLACEHOLDER || '');
        return "<div onclick='addOrderItem(window._searchResultMap[" + i + "])' style='display:flex;align-items:center;gap:10px;padding:10px 12px;border:1.5px solid #e4e4f0;border-radius:10px;cursor:pointer;background:#fff' onmouseenter='this.style.borderColor=\"#e8220e\"' onmouseleave='this.style.borderColor=\"#e4e4f0\"'>" +
          "<div style='width:38px;height:38px;border-radius:8px;overflow:hidden;border:1px solid #e4e4f0;background:#f5f5fa;flex-shrink:0'><img src='" + img + "' style='width:100%;height:100%;object-fit:cover'></div>" +
          "<div style='flex:1'><div style='font-size:13px;font-weight:700;color:#18182b'>" + p.name + "</div><div style='font-size:11px;color:#aaa;font-weight:600'>SKU: " + (p.code||'—') + " · Stock: " + qty + "</div></div>" +
          "<div style='font-size:13px;font-weight:800;color:#e8220e'>" + (typeof L === 'function' ? L(p.price) : p.price) + "</div>" +
          "</div>";
      }).join('');
    };
  }
    _installSearchItems();
  setTimeout(_installSearchItems, 500);
  setTimeout(_installSearchItems, 1500);
// Keep backend alive
setInterval(function() {
  fetch('https://api.galaxylive.lk/api/health').catch(function(){});
}, 5 * 60 * 1000);
// Lock report tabs for Basic plan
(function() {
  var LOCKED_TABS = ['stock','customers','users','finance'];

  function applyReportLock() {
    var pm = {monthly2k:'basic', monthly5k:'nova', stellar:'stellar', basic:'basic', nova:'nova', unlimited:'stellar'};
    function curPlan() {
      var u = JSON.parse(localStorage.getItem('galaxy_user') || sessionStorage.getItem(window.SESSION_KEY || 'galaxy_user') || '{}');
      return window._lockPlan || pm[String(u.plan || '').split(' ')[0].toLowerCase()] || 'basic';
    }
    fetch('https://api.galaxylive.lk/api/auth/me', { headers: { 'Authorization': 'Bearer ' + localStorage.getItem('galaxy_token') } })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        window._lockPlan = pm[String(d.plan || '').split(' ')[0].toLowerCase()] || 'basic';
        if (window._lockPlan !== 'basic') {
          var o = document.getElementById('plan-lock-overlay'); if (o) o.remove();
          var rr = document.getElementById('reports-root');
          if (rr) Array.from(rr.children).forEach(function (el) { el.style.filter = 'none'; el.style.pointerEvents = 'auto'; el.style.userSelect = 'auto'; });
        }
  }).catch(function () {});

    // Override setReportTab
    var orig = window.setReportTab;
    window.setReportTab = function(t) {
  if (orig) orig.apply(this, arguments);
  if (LOCKED_TABS.indexOf(t) !== -1 && curPlan() === 'basic') {
    showLockOverlay();
  }
};

    // Also intercept tab button clicks directly
    function interceptTabButtons() {
      var btns = document.querySelectorAll('[onclick*="setReportTab"]');
      btns.forEach(function(btn) {
        var match = btn.getAttribute('onclick').match(/setReportTab\(['"](\w+)['"]\)/);
        if (match && LOCKED_TABS.indexOf(match[1]) !== -1) {
        btn.onclick = function(e) { if (orig) orig.call(window, match[1]); if (curPlan() === 'basic') showLockOverlay(); };
        }
      });
    }

  function showLockOverlay() {
  var root = document.getElementById('reports-root');
  if (!root) return;
  setTimeout(function() {
    root.style.position = 'relative';
    var old = document.getElementById('plan-lock-overlay');
    if (old) old.remove();
    Array.from(root.children).forEach(function(el) {
    if (el.id === 'plan-lock-overlay') return;
    var isTabBar = el.querySelector && el.querySelector('[onclick*="setReportTab"]');
    if (isTabBar) {
    el.style.filter = 'none';
    el.style.pointerEvents = 'auto';
    el.style.userSelect = 'auto';
    el.style.position = 'relative';
    el.style.zIndex = '1000';
    return;
    }
    el.style.filter = 'blur(4px)';
    el.style.pointerEvents = 'none';
    el.style.userSelect = 'none';
    });
    var overlay = document.createElement('div');
    overlay.id = 'plan-lock-overlay';
    overlay.style.cssText = 'position:fixed;top:0;bottom:0;right:0;left:0;display:flex;flex-direction:column;align-items:center;justify-content:center;z-index:999;pointer-events:none;';
    overlay.innerHTML = '<div style="text-align:center;background:#fff;padding:32px 40px;border-radius:16px;box-shadow:0 4px 24px rgba(0,0,0,0.12);"><div style="font-size:36px;margin-bottom:12px;">🔒</div><div style="font-size:16px;font-weight:700;color:#1a1a2e;margin-bottom:8px;">Your plan can\'t access this report</div><div style="font-size:13px;color:#666;margin-bottom:16px;">Upgrade to Nova or Stellar to unlock all reports</div><button onclick="navigate(\'billing\')" style="background:linear-gradient(135deg,#ff5a30,#e8220e);color:#fff;border:none;padding:10px 24px;border-radius:8px;font-weight:700;cursor:pointer;">Upgrade Now →</button></div>';
    overlay.style.left = root.getBoundingClientRect().left + 'px';
    if (overlay.firstElementChild) overlay.firstElementChild.style.pointerEvents = 'auto';
    root.appendChild(overlay);
  }, 100);
}

    interceptTabButtons();

    // Watch for DOM changes (reports page re-renders)
    var observer = new MutationObserver(function() { interceptTabButtons(); });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', applyReportLock);
  } else {
    applyReportLock();
  }
})();
// Hide Transfer stock button for Basic plan
(function() {
  function hideTransferBtn() {
  var lsRaw = localStorage.getItem('galaxy_user'); var ssRaw = sessionStorage.getItem(window.SESSION_KEY || 'galaxy_user'); var lsObj = lsRaw ? JSON.parse(lsRaw) : {}; var ssObj = ssRaw ? JSON.parse(ssRaw) : {}; var u = lsObj.plan ? lsObj : ssObj;
  var pm = {monthly2k:'basic', monthly5k:'nova', stellar:'stellar', basic:'basic', nova:'nova', unlimited:'stellar'};
  var plan = pm[u.plan] || 'basic';
  if (plan !== 'basic') {
  if (document.body) document.body.classList.remove('galaxy-basic-plan');
  var s = document.getElementById('galaxy-basic-hide');
  if (s) s.remove();
  return;
}    

  // Add class to body once
  if (document.body) document.body.classList.add('galaxy-basic-plan');

  // Inject CSS once
  if (!document.getElementById('galaxy-basic-hide')) {
    var style = document.createElement('style');
    style.id = 'galaxy-basic-hide';
    style.textContent = '.galaxy-basic-plan button[onclick*="transfer"], .galaxy-basic-plan button[onclick*="Transfer"] { display: none !important; }';
    document.head.appendChild(style);
  }

  // Also force hide by text
  document.querySelectorAll('button').forEach(function(btn) {
    var t = btn.textContent.trim();
    if (t.includes('Transfer stock') || t === 'Transfer') {
      btn.style.setProperty('display', 'none', 'important');
    }
  });
}

  var observer = new MutationObserver(hideTransferBtn);
if (document.body) {
  observer.observe(document.body, { childList: true, subtree: true });
} else {
  document.addEventListener('DOMContentLoaded', function() {
    observer.observe(document.body, { childList: true, subtree: true });
  });
}
hideTransferBtn();
setInterval(hideTransferBtn, 500);
})();
// Fix billing renewal date — dynamic from trialStartsAt
(function() {

  var _renewalFetched = false;
  function applyRenewalPatch() {
    var u = JSON.parse(localStorage.getItem('galaxy_user') || sessionStorage.getItem(window.SESSION_KEY || 'galaxy_user') || '{}');
    var startDate = (u.business && (u.business.knoxStartDate || u.business.trialStartsAt)) || u.knoxStartDate || u.trialStartsAt;
    // Patch CLIENT_PLAN
    var plan = (u.plan || u.package_name || 'basic').toLowerCase();
    window.CLIENT_PLAN = plan;
    if (_renewalFetched) return;
    _renewalFetched = true;
    var token = localStorage.getItem('galaxy_token') || sessionStorage.getItem('galaxy_token');
    if (!token) return;
    fetch('https://api.galaxylive.lk/api/auth/me?t=' + Date.now(), {
      headers: { 'Authorization': 'Bearer ' + token }
    }).then(function(res){ return res.json(); }).then(function(data) {
      var start = data.business && (data.business.knox_start_date || data.business.knoxStartDate || data.business.trialStartsAt);
      if (data.nextDueDate) {
        window.PLAN_RENEWAL = data.nextDueDate;
      if(data.plan || data.package_name) {
        window.CLIENT_PLAN = (data.plan || data.package_name).toLowerCase();
      }
        var diffDays = Math.ceil((new Date(data.nextDueDate) - new Date()) / (1000 * 60 * 60 * 24));
        window.PLAN_RENEWAL_DAYS = diffDays;
        var _patchInterval = setInterval(function() {
  var found = false;
  document.querySelectorAll('*').forEach(function(el) {
    if (el.children.length === 0 && el.textContent.trim() === 'Loading...') {
      el.textContent = window.PLAN_RENEWAL;
      found = true;
    }
  });
  // Patch subtitle: find the small text under the renewal date and show days left
  if (window.PLAN_RENEWAL && window.PLAN_RENEWAL_DAYS !== undefined) {
    document.querySelectorAll('*').forEach(function(el) {
      if (el.children.length === 0 && el.textContent.trim() === window.PLAN_RENEWAL) {
        // Check if this is the subtitle (not the big date itself)
        var parent = el.parentElement;
        if (parent) {
          var siblings = Array.from(parent.children);
          var idx = siblings.indexOf(el);
          // If there's a sibling before us showing the same date, we're the subtitle
          if (siblings.some(function(s, i) { return i < idx && s.textContent.trim() === window.PLAN_RENEWAL; })) {
            el.textContent = window.PLAN_RENEWAL_DAYS + ' days left';
          }
        }
      }
    });
  }
}, 500);
        setTimeout(function(){ clearInterval(_patchInterval); }, 10000);
      }
      try {
        var uu = JSON.parse(localStorage.getItem('galaxy_user') || '{}');
        if (!uu.business) uu.business = {};
        uu.business.knoxStartDate = start;
        uu.business.knox_start_date = start;
        uu.business.trialStartsAt = start;
        uu.knoxStartDate = start;
        localStorage.setItem('galaxy_user', JSON.stringify(uu));
      } catch(e){}
      if (typeof window._origRenderBilling === 'function') window._origRenderBilling();
    }).catch(function(){});
    return;
  }

  var _hooked = false;
  function hookRenderBilling() {
    if (_hooked || typeof window.renderBillingPage !== 'function') return;
    var orig = window.renderBillingPage;
    window._origRenderBilling = orig;
    window.renderBillingPage = function() {
      _renewalFetched = false;
      applyRenewalPatch();
      return orig.apply(this, arguments);
    };
    _hooked = true;
  }

  var iv = setInterval(function() {
    if (typeof window.renderBillingPage === 'function') {
      hookRenderBilling();
      clearInterval(iv);
    }
  }, 200);
})();
})();


// ===== Server-side product paging helpers =====
window._fmtDMY = function (d) {
  const x = new Date(d);
  if (isNaN(x)) return '';
  return String(x.getDate()).padStart(2, '0') + '.' + String(x.getMonth() + 1).padStart(2, '0') + '.' + x.getFullYear();
};
window.mapApiProduct = function (p) {
  const stock = {};
  if (p.stock_levels) p.stock_levels.forEach(sl => { stock[sl.warehouse_id] = sl.quantity; });
  return {
    id: p.id, name: p.name, code: p.code || p.sku || '',
    price: p.selling_price, pp: p.purchase_price, stock,
    low: p.low_stock_threshold || 3, sold: p.total_sold || 0,
    dt: p.created_at ? window._fmtDMY(p.created_at) : '',
    on: p.is_active !== false, images: p.images || [],
    cat: p.category || '', desc: p.description || '',
    weight: p.weight || 0, _raw: p,
    warrantyValue: p.warranty_value || 0, warrantyUnit: p.warranty_unit || 'month', // warranty from the backend
    created_at: p.created_at || '', creator_name: p.creator_name || null,
  };
};

// Returns ONLY the new products (not already loaded). Caller adds them to `products`.
window.loadMoreProducts = async function (search) {
  if (window._pLoading) return [];
  window._pLoading = true;
  try {
    const offset = search ? 0 : (window._pOffset ?? (window.products || []).length);
    const r = await window.GalaxyAPI.ProductsAPI.page(offset, search ? 100 : 50, search || '');
    const list = (r.products || []).map(window.mapApiProduct);
    if (!search) {
      window._pOffset = offset + list.length;
      window._productsTotal = r.total;
    }
    const have = new Set((window.products || []).map(x => x.id));
    return list.filter(x => !have.has(x.id));
    } catch (e) {
    console.error('loadMoreProducts failed:', e);
    return [];
    } finally {
    window._pLoading = false;
  }
};