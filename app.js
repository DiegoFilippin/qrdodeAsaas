// ===== Configuration =====
const API_URL = 'http://localhost:3333';

// Supabase Realtime Client
const SUPABASE_URL = 'https://cgiigjiulurmiunmakpt.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNnaWlnaml1bHVybWl1bm1ha3B0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzAxNTQzNzIsImV4cCI6MjA4NTczMDM3Mn0.B34FYhmR5ACmvEsTS484EfQupWrHbCPDT212TJqp_F8';

const supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
let realtimeSubscription = null;
let currentPaymentId = null;

// ===== Login Config =====
const AUTH_CREDENTIALS = {
  email: 'dev@synsoft.com.br',
  password: 'N3xm3dia99!',
};

// ===== Pricing Table =====
const PRICE_TABLE = {
  1: 39.90,
  2: 70.00,
  3: 100.00,
  4: 130.00,
};
const EXTRA_CUP_PRICE = 30.00;

function calculatePrice(qty) {
  if (qty <= 4) return PRICE_TABLE[qty];
  return 150.00 + (qty - 5) * EXTRA_CUP_PRICE;
}

function formatPrice(value) {
  const parts = value.toFixed(2).split('.');
  return { integer: parts[0], decimal: parts[1] };
}

// ===== DOM Elements =====
const form = document.getElementById('pix-form');
const formCard = document.getElementById('form-card');
const resultCard = document.getElementById('result-card');
const btnGerar = document.getElementById('btn-gerar');
const btnText = document.querySelector('.btn-text');
const btnLoader = document.querySelector('.btn-loader');
const errorMessage = document.getElementById('error-message');
const vendedorSelect = document.getElementById('vendedor');

// Quantity elements
const qtyValue = document.getElementById('qty-value');
const qtyMinus = document.getElementById('qty-minus');
const qtyPlus = document.getElementById('qty-plus');
const qtyPriceInfo = document.getElementById('qty-price-info');
const priceAmount = document.getElementById('price-amount');
const priceCents = document.getElementById('price-cents');
const priceRows = document.querySelectorAll('.price-row');

// Tab elements
const tabBtns = document.querySelectorAll('.tab-btn');
const tabContents = document.querySelectorAll('.tab-content');

// Status elements
const statusBanner = document.getElementById('payment-status-banner');
const statusIcon = document.getElementById('status-icon');
const statusTitle = document.getElementById('status-title');
const statusSubtitle = document.getElementById('status-subtitle');
const qrFrame = document.getElementById('qr-frame');
const copySection = document.getElementById('copy-section');

let currentQty = 1;
let vendedoresCache = [];

// ===== Quantity Controls =====
function updatePriceDisplay() {
  const price = calculatePrice(currentQty);
  const { integer, decimal } = formatPrice(price);

  priceAmount.textContent = integer;
  priceCents.textContent = `,${decimal}`;

  const copoLabel = currentQty === 1 ? 'copo' : 'copos';
  qtyPriceInfo.textContent = `${currentQty} ${copoLabel}`;

  priceRows.forEach((row, index) => {
    row.classList.remove('active');
    if (currentQty <= 4 && index === currentQty - 1) {
      row.classList.add('active');
    } else if (currentQty >= 5 && index === 4) {
      row.classList.add('active');
    }
  });

  qtyValue.textContent = currentQty;
  qtyValue.classList.remove('pop');
  qtyValue.offsetHeight;
  qtyValue.classList.add('pop');
}

qtyMinus.addEventListener('click', () => {
  if (currentQty > 1) { currentQty--; updatePriceDisplay(); }
});

qtyPlus.addEventListener('click', () => {
  if (currentQty < 50) { currentQty++; updatePriceDisplay(); }
});

updatePriceDisplay();

// ===== Tab Navigation with Login Protection =====
tabBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    const tabId = btn.dataset.tab;

    // Protect vendedores tab with login
    if (tabId === 'vendedores') {
      if (!sessionStorage.getItem('vendedores_auth')) {
        showLoginModal();
        return;
      }
    }

    switchTab(tabId);
  });
});

function switchTab(tabId) {
  tabBtns.forEach(b => b.classList.remove('active'));
  document.querySelector(`[data-tab="${tabId}"]`).classList.add('active');

  tabContents.forEach(c => c.style.display = 'none');
  document.getElementById(`tab-content-${tabId}`).style.display = 'block';

  if (tabId === 'vendas') loadVendas();
  if (tabId === 'vendedores') loadVendedoresList();
}

// ===== Login Modal =====
const loginModal = document.getElementById('login-modal');
const loginForm = document.getElementById('login-form');
const loginError = document.getElementById('login-error');
const btnCancelLogin = document.getElementById('btn-cancel-login');

function showLoginModal() {
  loginModal.style.display = 'flex';
  loginError.style.display = 'none';
  document.getElementById('login-email').value = '';
  document.getElementById('login-senha').value = '';
  document.getElementById('login-email').focus();
}

function hideLoginModal() {
  loginModal.style.display = 'none';
}

loginForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const email = document.getElementById('login-email').value.trim();
  const senha = document.getElementById('login-senha').value;

  if (email === AUTH_CREDENTIALS.email && senha === AUTH_CREDENTIALS.password) {
    sessionStorage.setItem('vendedores_auth', 'true');
    hideLoginModal();
    switchTab('vendedores');
  } else {
    loginError.textContent = 'Email ou senha incorretos.';
    loginError.style.display = 'block';
    loginError.style.animation = 'none';
    loginError.offsetHeight;
    loginError.style.animation = 'shake 0.4s ease-in-out';
  }
});

btnCancelLogin.addEventListener('click', hideLoginModal);

loginModal.addEventListener('click', (e) => {
  if (e.target === loginModal) hideLoginModal();
});

// ===== Load Vendedores into Select =====
async function loadVendedores() {
  try {
    const response = await fetch(`${API_URL}/vendedores`);
    vendedoresCache = await response.json();

    vendedorSelect.innerHTML = '<option value="">Selecione o vendedor...</option>';

    if (vendedoresCache.length === 0) {
      vendedorSelect.innerHTML = '<option value="">Nenhum vendedor cadastrado</option>';
      return;
    }

    vendedoresCache.forEach(v => {
      const opt = document.createElement('option');
      opt.value = v.id;
      opt.textContent = v.nome;
      vendedorSelect.appendChild(opt);
    });

    // Restore saved vendedor from cache
    const savedVendedor = localStorage.getItem('vendedor_selecionado');
    if (savedVendedor && vendedoresCache.some(v => v.id === savedVendedor)) {
      vendedorSelect.value = savedVendedor;
    }

    // Also populate the filter
    const filterEl = document.getElementById('filter-vendedor');
    filterEl.innerHTML = '<option value="todos">Todos</option>';
    vendedoresCache.forEach(v => {
      const opt = document.createElement('option');
      opt.value = v.nome;
      opt.textContent = v.nome;
      filterEl.appendChild(opt);
    });
  } catch (err) {
    console.error('Erro ao carregar vendedores:', err);
    vendedorSelect.innerHTML = '<option value="">Erro ao carregar</option>';
  }
}

loadVendedores();

// Save vendedor selection to localStorage
vendedorSelect.addEventListener('change', () => {
  if (vendedorSelect.value) {
    localStorage.setItem('vendedor_selecionado', vendedorSelect.value);
  }
});

// ===== Show/Hide Error =====
function showError(message) {
  errorMessage.textContent = message;
  errorMessage.style.display = 'block';
  errorMessage.style.animation = 'none';
  errorMessage.offsetHeight;
  errorMessage.style.animation = 'shake 0.4s ease-in-out';
}

function hideError() {
  errorMessage.style.display = 'none';
}

// ===== Loading State =====
function setLoading(loading) {
  btnGerar.disabled = loading;
  btnText.style.display = loading ? 'none' : 'flex';
  btnLoader.style.display = loading ? 'flex' : 'none';
}

// ===== Form Submit =====
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  hideError();

  const randomChar = Math.random().toString(36).substring(2, 6).toUpperCase();
  const nome = `Venda-${randomChar}`;
  const vendedor_id = vendedorSelect.value;
  const quantidade = currentQty;
  const valor = calculatePrice(quantidade);

  if (!vendedor_id) {
    showError('Por favor, selecione o vendedor.');
    vendedorSelect.focus();
    return;
  }

  setLoading(true);

  try {
    const response = await fetch(`${API_URL}/gerar-pix`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nome_cliente: nome,
        vendedor_id,
        quantidade,
        valor,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Erro ao gerar cobrança PIX.');
    }

    // Find vendedor name
    const vendedorNome = vendedoresCache.find(v => v.id === vendedor_id)?.nome || vendedor_id;
    showResult(data, nome, vendedorNome, quantidade, valor);

    // Start realtime listening
    startRealtimeListener(data.paymentId);

  } catch (err) {
    console.error('Error:', err);
    showError(err.message || 'Erro de conexão.');
  } finally {
    setLoading(false);
  }
});

// ===== Show Result =====
function showResult(data, nome, vendedorNome, quantidade, valor) {
  formCard.style.display = 'none';
  resultCard.style.display = 'block';

  // Reset status to waiting
  setPaymentStatus('PENDING');

  const qrImg = document.getElementById('qr-code-img');
  if (data.qrCodeImage) {
    qrImg.src = `data:image/png;base64,${data.qrCodeImage}`;
  } else if (data.qrCodeUrl) {
    qrImg.src = data.qrCodeUrl;
  }

  document.getElementById('pix-code').value = data.pixCode || '';
  document.getElementById('info-vendedor').textContent = vendedorNome;
  document.getElementById('info-nome').textContent = nome;

  const copoLabel = quantidade === 1 ? 'Copo' : 'Copos';
  document.getElementById('info-produto').textContent = `${quantidade} ${copoLabel}`;
  document.getElementById('info-valor').textContent = `R$ ${valor.toFixed(2).replace('.', ',')}`;

  currentPaymentId = data.paymentId;

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ===== Payment Status Updates =====
function setPaymentStatus(status) {
  const isPaid = ['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH'].includes(status);

  if (isPaid) {
    statusBanner.className = 'payment-status-banner status-paid';
    statusIcon.innerHTML = `
      <svg class="check-icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
        <polyline points="22 4 12 14.01 9 11.01" />
      </svg>
    `;
    statusTitle.textContent = '✓ PAGAMENTO CONFIRMADO!';
    statusSubtitle.textContent = 'O pagamento foi recebido com sucesso';

    // Add overlay to QR code
    qrFrame.classList.add('paid');

    // Pulse the new charge button
    document.getElementById('btn-new').classList.add('pulse');

    // Scroll to top to see the status
    window.scrollTo({ top: 0, behavior: 'smooth' });

  } else if (status === 'OVERDUE') {
    statusBanner.className = 'payment-status-banner status-waiting';
    statusBanner.style.background = 'rgba(231, 76, 60, 0.1)';
    statusBanner.style.borderColor = 'rgba(231, 76, 60, 0.25)';
    statusIcon.innerHTML = `
      <svg class="check-icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="color: var(--danger)">
        <circle cx="12" cy="12" r="10" />
        <line x1="15" y1="9" x2="9" y2="15" />
        <line x1="9" y1="9" x2="15" y2="15" />
      </svg>
    `;
    statusTitle.textContent = 'Cobrança Vencida';
    statusTitle.style.color = 'var(--danger)';
    statusSubtitle.textContent = 'O prazo do pagamento expirou';

  } else {
    // Pending / Waiting
    statusBanner.className = 'payment-status-banner status-waiting';
    statusBanner.style.background = '';
    statusBanner.style.borderColor = '';
    statusIcon.innerHTML = `
      <svg class="spinner-status" viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="3" fill="none" stroke-dasharray="31.4 31.4" stroke-linecap="round"/>
      </svg>
    `;
    statusTitle.textContent = 'Aguardando Pagamento';
    statusTitle.style.color = '';
    statusSubtitle.textContent = 'O QR Code está ativo';

    qrFrame.classList.remove('paid');
    document.getElementById('btn-new').classList.remove('pulse');
  }
}

// ===== Supabase Realtime Listener =====
function startRealtimeListener(paymentId) {
  // Cleanup previous subscription
  stopRealtimeListener();

  console.log(`📡 Realtime: ouvindo pagamento ${paymentId}...`);

  realtimeSubscription = supabaseClient
    .channel(`payment-${paymentId}`)
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'vendas_copos',
        filter: `payment_id=eq.${paymentId}`,
      },
      (payload) => {
        console.log('📡 Realtime update:', payload.new.status);
        const newStatus = payload.new.status;
        setPaymentStatus(newStatus);
      }
    )
    .subscribe((status) => {
      console.log(`📡 Realtime status: ${status}`);
    });
}

function stopRealtimeListener() {
  if (realtimeSubscription) {
    supabaseClient.removeChannel(realtimeSubscription);
    realtimeSubscription = null;
    console.log('📡 Realtime: desconectado');
  }
}

// ===== Copy Button =====
document.getElementById('btn-copy').addEventListener('click', async () => {
  const pixCode = document.getElementById('pix-code').value;
  if (!pixCode) return;

  try {
    await navigator.clipboard.writeText(pixCode);
    const feedback = document.getElementById('copy-feedback');
    feedback.style.display = 'inline-block';
    setTimeout(() => { feedback.style.display = 'none'; }, 2500);
  } catch (err) {
    const input = document.getElementById('pix-code');
    input.select();
    document.execCommand('copy');
  }
});

// ===== New Charge Button =====
document.getElementById('btn-new').addEventListener('click', () => {
  // Stop listening
  stopRealtimeListener();
  currentPaymentId = null;

  resultCard.style.display = 'none';
  formCard.style.display = 'block';
  form.reset();
  currentQty = 1;
  updatePriceDisplay();
  hideError();

  // Restore saved vendedor
  const saved = localStorage.getItem('vendedor_selecionado');
  if (saved) vendedorSelect.value = saved;

  // Reset QR frame
  qrFrame.classList.remove('paid');
  document.getElementById('btn-new').classList.remove('pulse');

  formCard.style.animation = 'none';
  formCard.offsetHeight;
  formCard.style.animation = 'slideUp 0.4s ease-out';
});

// ========================================
// VENDAS TAB
// ========================================
const filterVendedor = document.getElementById('filter-vendedor');
const btnRefresh = document.getElementById('btn-refresh');
const vendasList = document.getElementById('vendas-list');
const vendasEmpty = document.getElementById('vendas-empty');

let todasVendas = [];
let currentPage = 1;
const itemsPerPage = 20;

filterVendedor.addEventListener('change', loadVendas);
btnRefresh.addEventListener('click', loadVendas);

async function loadVendas() {
  const vendedor = filterVendedor.value;

  vendasList.innerHTML = `
    <div class="vendas-loading">
      <svg class="spinner" viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="3" fill="none" stroke-dasharray="31.4 31.4" stroke-linecap="round"/>
      </svg>
      Carregando vendas...
    </div>
  `;
  vendasEmpty.style.display = 'none';

  try {
    const response = await fetch(`${API_URL}/vendas?vendedor=${vendedor}`);
    const vendas = await response.json();

    if (!Array.isArray(vendas) || vendas.length === 0) {
      vendasList.innerHTML = '';
      vendasEmpty.style.display = 'flex';
      const pag = document.getElementById('vendas-pagination');
      if (pag) pag.style.display = 'none';
      updateStats([]);
      renderChart([]);
      return;
    }

    vendasEmpty.style.display = 'none';
    updateStats(vendas);
    renderChart(vendas);
    todasVendas = vendas;
    currentPage = 1;
    renderVendas();
  } catch (err) {
    console.error('Erro ao carregar vendas:', err);
    vendasList.innerHTML = '<div class="vendas-empty"><p>Erro ao carregar vendas.</p></div>';
  }
}

function updateStats(vendas) {
  const total = vendas.length;
  const pending = vendas.filter(v => v.status === 'PENDING').length;
  const received = vendas.filter(v =>
    v.status === 'RECEIVED' || v.status === 'CONFIRMED' || v.status === 'RECEIVED_IN_CASH'
  ).length;
  const overdue = vendas.filter(v => v.status === 'OVERDUE').length;

  document.getElementById('stat-total').textContent = total;
  document.getElementById('stat-pending').textContent = pending;
  document.getElementById('stat-received').textContent = received;
  document.getElementById('stat-overdue').textContent = overdue;
}

let vendasChart = null;

function renderChart(vendas) {
  const ctx = document.getElementById('vendas-chart');
  if (!ctx || typeof Chart === 'undefined') return;

  const paidSales = vendas.filter(v => ['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH'].includes(v.status));

  const groupedData = {};

  paidSales.forEach(venda => {
    const d = new Date(venda.created_at);

    const sortKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}`;
    const displayLabel = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}h`;

    const qty = venda.quantidade || 1;

    if (!groupedData[sortKey]) {
      groupedData[sortKey] = { label: displayLabel, count: 0 };
    }
    groupedData[sortKey].count += qty;
  });

  const sortedKeys = Object.keys(groupedData).sort();
  const labels = sortedKeys.map(k => groupedData[k].label);
  const data = sortedKeys.map(k => groupedData[k].count);

  if (vendasChart) {
    vendasChart.destroy();
  }

  vendasChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels: labels,
      datasets: [{
        label: 'Copos Vendidos (Por Hora)',
        data: data,
        borderColor: '#2ecc71',
        backgroundColor: 'rgba(46, 204, 113, 0.2)',
        borderWidth: 2,
        tension: 0.3,
        fill: true,
        pointBackgroundColor: '#c4a452',
        pointBorderColor: '#fff',
        pointRadius: 4,
        pointHoverRadius: 6
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          display: true,
          labels: { color: '#f0ead6' }
        }
      },
      scales: {
        x: {
          ticks: { color: '#b8a97e' },
          grid: { color: 'rgba(196, 164, 82, 0.1)' }
        },
        y: {
          beginAtZero: true,
          ticks: { color: '#b8a97e', stepSize: 1 },
          grid: { color: 'rgba(196, 164, 82, 0.1)' }
        }
      }
    }
  });
}

function renderVendas() {
  const start = (currentPage - 1) * itemsPerPage;
  const end = start + itemsPerPage;
  const vendasToRender = todasVendas.slice(start, end);

  vendasList.innerHTML = vendasToRender.map((venda, index) => {
    const statusClass = getStatusClass(venda.status);
    const statusLabel = getStatusLabel(venda.status);
    const date = new Date(venda.created_at).toLocaleDateString('pt-BR', {
      day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit',
    });

    const qty = venda.quantidade || '?';
    const copoLabel = qty === 1 ? 'copo' : 'copos';

    let actionButton = '';
    if (venda.status === 'PENDING' && venda.pix_code) {
      const globalIndex = start + index;
      actionButton = `<button class="btn-ver-qr" title="Ver QR Code" onclick="reopenQRCode(${globalIndex})">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3h6v6H3z" /><path d="M15 3h6v6h-6z" /><path d="M3 15h6v6H3z" /><path d="M21 21v-6h-6" /><path d="M21 15v6" /><path d="M15 15v6" /><path d="M18 15v6" /></svg>
      </button>`;
    }

    return `
      <div class="venda-item">
        <div class="venda-info">
          <div class="venda-nome">${escapeHtml(venda.nome_cliente)}</div>
          <div class="venda-meta">
            <span class="venda-vendedor">${escapeHtml(venda.vendedor)}</span>
            <span>${qty} ${copoLabel}</span>
            <span>${date}</span>
          </div>
        </div>
        <div class="venda-actions-container">
          <span class="status-badge ${statusClass}">${statusLabel}</span>
          <div class="venda-valor">R$ ${Number(venda.valor).toFixed(2).replace('.', ',')}</div>
          ${actionButton}
        </div>
      </div>
    `;
  }).join('');

  renderPagination();
}

function renderPagination() {
  let paginationContainer = document.getElementById('vendas-pagination');
  if (!paginationContainer) {
    paginationContainer = document.createElement('div');
    paginationContainer.id = 'vendas-pagination';
    paginationContainer.className = 'pagination-controls';
    vendasList.parentNode.insertBefore(paginationContainer, vendasList.nextSibling);
  }

  const totalPages = Math.ceil(todasVendas.length / itemsPerPage);
  if (totalPages <= 1) {
    paginationContainer.style.display = 'none';
    return;
  }

  paginationContainer.style.display = 'flex';
  paginationContainer.innerHTML = `
    <button class="btn-page" onclick="changePage(-1)" ${currentPage === 1 ? 'disabled' : ''}>Anterior</button>
    <span class="page-info">Página ${currentPage} de ${totalPages}</span>
    <button class="btn-page" onclick="changePage(1)" ${currentPage === totalPages ? 'disabled' : ''}>Próxima</button>
  `;
}

window.changePage = function (delta) {
  currentPage += delta;
  renderVendas();
};

window.reopenQRCode = function (index) {
  const venda = todasVendas[index];
  if (!venda || !venda.pix_code) return;

  const data = {
    pixCode: venda.pix_code,
    paymentId: venda.payment_id,
    qrCodeUrl: `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(venda.pix_code)}`
  };

  showResult(data, venda.nome_cliente, venda.vendedor, venda.quantidade, venda.valor);
  startRealtimeListener(venda.payment_id);
  switchTab('nova-cobranca');
};

function getStatusClass(status) {
  switch (status) {
    case 'PENDING': return 'status-pending';
    case 'RECEIVED':
    case 'CONFIRMED': return 'status-received';
    case 'RECEIVED_IN_CASH': return 'status-received-cash';
    case 'OVERDUE': return 'status-overdue';
    case 'DELETED': return 'status-deleted';
    case 'REFUNDED': return 'status-refunded';
    default: return 'status-pending';
  }
}

function getStatusLabel(status) {
  switch (status) {
    case 'PENDING': return 'Pendente';
    case 'RECEIVED': return 'Recebido';
    case 'CONFIRMED': return 'Confirmado';
    case 'RECEIVED_IN_CASH': return 'Recebido';
    case 'OVERDUE': return 'Vencido';
    case 'DELETED': return 'Excluído';
    case 'REFUNDED': return 'Estornado';
    default: return status;
  }
}

// ========================================
// VENDEDORES TAB
// ========================================
const vendedorForm = document.getElementById('vendedor-form');
const vendedorNomeInput = document.getElementById('vendedor-nome');
const vendedorCpfInput = document.getElementById('vendedor-cpf');
const vendedorError = document.getElementById('vendedor-error');
const vendedorSuccess = document.getElementById('vendedor-success');
const vendedoresList = document.getElementById('vendedores-list');
const btnAddVendedor = document.getElementById('btn-add-vendedor');

// CPF mask for vendedor
vendedorCpfInput.addEventListener('input', (e) => {
  let value = e.target.value.replace(/\D/g, '');
  if (value.length > 11) value = value.slice(0, 11);

  if (value.length > 9) {
    value = value.replace(/(\d{3})(\d{3})(\d{3})(\d{1,2})/, '$1.$2.$3-$4');
  } else if (value.length > 6) {
    value = value.replace(/(\d{3})(\d{3})(\d{1,3})/, '$1.$2.$3');
  } else if (value.length > 3) {
    value = value.replace(/(\d{3})(\d{1,3})/, '$1.$2');
  }

  e.target.value = value;
});

vendedorForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  vendedorError.style.display = 'none';
  vendedorSuccess.style.display = 'none';

  const nome = vendedorNomeInput.value.trim();
  const cpf = vendedorCpfInput.value.replace(/\D/g, '');

  if (!nome || nome.length < 2) {
    vendedorError.textContent = 'Informe o nome do vendedor.';
    vendedorError.style.display = 'block';
    return;
  }

  if (cpf.length !== 11) {
    vendedorError.textContent = 'CPF inválido.';
    vendedorError.style.display = 'block';
    return;
  }

  btnAddVendedor.disabled = true;

  try {
    const response = await fetch(`${API_URL}/vendedores`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nome, cpf_cnpj: cpf }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Erro ao criar vendedor.');
    }

    vendedorSuccess.textContent = `✓ Vendedor "${nome}" cadastrado com sucesso!`;
    vendedorSuccess.style.display = 'block';
    vendedorForm.reset();

    // Reload everywhere
    await loadVendedoresList();
    await loadVendedores();

    setTimeout(() => { vendedorSuccess.style.display = 'none'; }, 3000);
  } catch (err) {
    vendedorError.textContent = err.message;
    vendedorError.style.display = 'block';
  } finally {
    btnAddVendedor.disabled = false;
  }
});

async function loadVendedoresList() {
  try {
    const responseV = await fetch(`${API_URL}/vendedores`);
    const vendedores = await responseV.json();

    const responseVendas = await fetch(`${API_URL}/vendas?vendedor=todos`);
    const vendas = await responseVendas.json();

    const coposPagosPorVendedor = {};

    if (Array.isArray(vendas)) {
      vendas.forEach(v => {
        const isPaid = ['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH'].includes(v.status);
        const qty = v.quantidade || 1;

        if (!coposPagosPorVendedor[v.vendedor]) coposPagosPorVendedor[v.vendedor] = 0;

        if (isPaid) {
          coposPagosPorVendedor[v.vendedor] += qty;
        }
      });
    }

    if (!vendedores.length) {
      vendedoresList.innerHTML = '<div class="vendas-empty"><p>Nenhum vendedor cadastrado</p></div>';
      return;
    }

    vendedoresList.innerHTML = vendedores.map(v => {
      const initials = v.nome.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();
      const cpfFormatted = v.cpf_cnpj.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
      const coposPagos = coposPagosPorVendedor[v.nome] || 0;

      return `
        <div class="vendedor-item">
          <div class="vendedor-avatar">${initials}</div>
          <div class="vendedor-item-info">
            <div class="vendedor-item-nome">${escapeHtml(v.nome)}</div>
            <div class="vendedor-item-cpf">${cpfFormatted}</div>
          </div>
          <div style="display: flex; flex-direction: column; align-items: flex-end; gap: 4px;">
            <span class="vendedor-item-badge">${v.asaas_customer_id ? 'Ativo' : 'Pendente'}</span>
            <span class="vendedor-item-badge" style="background: rgba(46,204,113,0.15); color: var(--success);">
              ${coposPagos} copos vendidos
            </span>
          </div>
        </div>
      `;
    }).join('');
  } catch (err) {
    console.error('Erro ao carregar vendedores:', err);
    vendedoresList.innerHTML = '<div class="vendas-empty"><p>Erro ao carregar vendedores.</p></div>';
  }
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}
