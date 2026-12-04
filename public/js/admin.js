/**
 * Модуль административной панели (управление бронями, площадками, блокировками, пользователями и логами).
 */

let currentAdminTab = 'bookings';
let cachedSportTypes = [];
let cachedDistricts = [];
let cachedVenues = [];
let cachedRoles = [];
let cachedOrganizations = [];

let cachedAdminBookings = [];
let cachedAdminVenues = [];
let cachedAdminBlocks = [];
let cachedAdminUsers = [];
let cachedAdminLogs = [];
let cachedAdminFeedback = [];

const adminSortState = {
  bookings: { key: 'start_at', dir: 'desc' },
  venues: { key: 'id', dir: 'asc' },
  blocks: { key: 'start_at', dir: 'desc' },
  users: { key: 'id', dir: 'asc' },
  logs: { key: 'created_at', dir: 'desc' },
};

document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAuth(['admin', 'venue_manager'])) return;

  const currentUser = getUser();
  if (currentUser && currentUser.role_name === 'admin') {
    document.getElementById('admin-tab-logs')?.classList.remove('hidden');
  } else {
    document.getElementById('admin-tab-users')?.classList.add('hidden');
    document.querySelector('button[onclick="openCreateVenueModal()"]')?.classList.add('hidden');
  }

  await loadDictionariesForModals();
  await loadVenuesForModals();

  setupAdminForms();
  switchAdminTab('bookings');
});

// Переключение вкладок админ-панели
function switchAdminTab(tab) {
  currentAdminTab = tab;

  const tabs = ['bookings', 'venues', 'blocks', 'users', 'logs', 'feedback'];
  tabs.forEach(t => {
    const btn = document.getElementById(`admin-tab-${t}`);
    const sec = document.getElementById(`section-${t}`);
    if (!btn || !sec) return;
    const isHidden = btn.classList.contains('hidden');
    if (t === tab) {
      btn.className = 'px-4 py-2 text-sm font-semibold text-[#1A1A1A] bg-white border border-[#E5E7EB] rounded-lg whitespace-nowrap transition';
      sec.classList.remove('hidden');
    } else {
      btn.className = 'px-4 py-2 text-sm font-medium text-[#6B7280] hover:text-[#1A1A1A] rounded-lg whitespace-nowrap transition';
      sec.classList.add('hidden');
    }
    if (isHidden) btn.classList.add('hidden');
  });

  if (tab === 'bookings') loadAdminBookings();
  if (tab === 'venues') loadAdminVenues();
  if (tab === 'blocks') loadAdminBlocks();
  if (tab === 'users') loadAdminUsers();
  if (tab === 'logs') loadAdminLogs();
  if (tab === 'feedback') loadAdminFeedback();
}

// Универсальная сортировка таблиц
function setAdminSort(table, key) {
  const state = adminSortState[table];
  if (!state) return;

  if (state.key === key) {
    state.dir = state.dir === 'asc' ? 'desc' : 'asc';
  } else {
    state.key = key;
    state.dir = 'asc';
  }

  if (table === 'bookings') renderAdminBookings();
  if (table === 'venues') renderAdminVenues();
  if (table === 'blocks') renderAdminBlocks();
  if (table === 'users') renderAdminUsers();
  if (table === 'logs') renderAdminLogs();
}

function sortAdminList(list, table) {
  const state = adminSortState[table];
  if (!state) return list;
  const { key, dir } = state;
  const mult = dir === 'asc' ? 1 : -1;

  return [...list].sort((a, b) => {
    let va = a[key];
    let vb = b[key];

    if (va === null || va === undefined) va = '';
    if (vb === null || vb === undefined) vb = '';

    if (typeof va === 'boolean' || typeof vb === 'boolean') {
      return ((va === vb ? 0 : va ? 1 : -1)) * mult;
    }

    if (typeof va === 'number' && typeof vb === 'number') {
      return (va - vb) * mult;
    }

    const sa = String(va).toLowerCase();
    const sb = String(vb).toLowerCase();
    return sa.localeCompare(sb, 'ru', { numeric: true }) * mult;
  });
}

function updateSortIndicators(table) {
  const state = adminSortState[table];
  document.querySelectorAll(`[data-sort-ind^="${table}:"]`).forEach(el => {
    const [, col] = el.getAttribute('data-sort-ind').split(':');
    if (state && state.key === col) {
      el.textContent = state.dir === 'asc' ? ' ▲' : ' ▼';
      el.className = 'text-[#16a34a]';
    } else {
      el.textContent = ' ⇅';
      el.className = 'text-slate-300';
    }
  });
}

// 1. ЗАГРУЗКА И УПРАВЛЕНИЕ БРОНИРОВАНИЯМИ
async function loadAdminBookings() {
  const tbody = document.getElementById('admin-bookings-tbody');
  const countEl = document.getElementById('admin-bookings-count');
  const statusFilter = document.getElementById('admin-filter-status').value;

  tbody.innerHTML = `<tr><td colspan="6" class="p-8 text-center text-slate-400 text-xs">Загрузка...</td></tr>`;

  try {
    const params = {};
    if (statusFilter) params.status = statusFilter;

    const res = await api.get('/admin/bookings', { params });
    cachedAdminBookings = res.data || [];
    countEl.textContent = `Всего: ${cachedAdminBookings.length}`;
    renderAdminBookings();
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="6" class="p-8 text-center text-red-500 text-xs">${escapeHtml(err.error || 'Ошибка')}</td></tr>`;
  }
}

function renderAdminBookings() {
  const tbody = document.getElementById('admin-bookings-tbody');
  updateSortIndicators('bookings');

  const bookings = sortAdminList(cachedAdminBookings, 'bookings');
  if (bookings.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="p-8 text-center text-slate-400 text-xs">Бронирований не найдено</td></tr>`;
    return;
  }

  const statusBadges = {
    confirmed: '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">Подтверждено</span>',
    pending: '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">На согласовании</span>',
    cancelled: '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-500 line-through">Отменено</span>',
  };

  tbody.innerHTML = bookings.map(b => `
    <tr class="hover:bg-slate-50/80 transition">
      <td class="p-3.5">
        <span class="font-bold text-slate-900 block text-xs">№ ${b.id} — ${escapeHtml(b.venue_name)}</span>
        <span class="text-[11px] text-slate-400 block">${escapeHtml(b.sport_type_name)}</span>
      </td>
      <td class="p-3.5">
        <span class="font-semibold text-slate-800 block">${escapeHtml(b.organization_name || 'Без ОУ')}</span>
        <span class="text-[11px] text-slate-500">${escapeHtml(b.user_full_name || [b.user_last_name, b.user_first_name, b.user_patronymic].filter(Boolean).join(' ') || 'Пользователь')} (${escapeHtml(b.user_email)})</span>
      </td>
      <td class="p-3.5 whitespace-nowrap">
        <span class="font-semibold text-slate-800 block">${formatDate(b.start_at)}</span>
        <span class="text-[11px] text-[#166534] font-medium">${formatTime(b.start_at)} — ${formatTime(b.end_at)}</span>
      </td>
      <td class="p-3.5">
        <span class="block truncate max-w-xs text-slate-700" title="${escapeHtml(b.purpose)}">${escapeHtml(b.purpose)}</span>
        <span class="text-[11px] text-slate-400">Участников: <b>${b.participants_count}</b></span>
      </td>
      <td class="p-3.5">
        ${statusBadges[b.status] || b.status}
      </td>
      <td class="p-3.5 text-right whitespace-nowrap">
        <div class="flex items-center justify-end gap-1.5">
          ${b.status !== 'confirmed' ? `
            <button onclick="changeBookingStatus(${b.id}, 'confirmed')" class="px-2.5 py-1 text-[11px] font-semibold bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-lg transition" title="Подтвердить">
              ✓
            </button>
          ` : ''}
          ${b.status !== 'cancelled' ? `
            <button onclick="changeBookingStatus(${b.id}, 'cancelled')" class="px-2.5 py-1 text-[11px] font-semibold bg-red-50 hover:bg-red-100 text-red-600 rounded-lg transition" title="Отменить">
              ✕
            </button>
          ` : ''}
        </div>
      </td>
    </tr>
  `).join('');
}

async function changeBookingStatus(id, newStatus) {
  try {
    await api.patch(`/admin/bookings/${id}/status`, { status: newStatus });
    showSuccess('Статус обновлен');
    loadAdminBookings();
  } catch (err) {
    showError('Ошибка', err.error || 'Не удалось обновить статус');
  }
}

// 2. ЗАГРУЗКА И УПРАВЛЕНИЕ ПЛОЩАДКАМИ
async function loadAdminVenues() {
  const tbody = document.getElementById('admin-venues-tbody');
  tbody.innerHTML = `<tr><td colspan="8" class="p-8 text-center text-slate-400 text-xs">Загрузка...</td></tr>`;

  try {
    const res = await api.get('/admin/venues');
    cachedAdminVenues = res.data || [];
    renderAdminVenues();
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="8" class="p-8 text-center text-red-500 text-xs">${escapeHtml(err.error || 'Ошибка')}</td></tr>`;
  }
}

function renderAdminVenues() {
  const tbody = document.getElementById('admin-venues-tbody');
  updateSortIndicators('venues');

  const venues = sortAdminList(cachedAdminVenues, 'venues');
  if (venues.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" class="p-8 text-center text-slate-400 text-xs">Площадок не найдено</td></tr>`;
    return;
  }

  tbody.innerHTML = venues.map(v => `
    <tr class="hover:bg-slate-50/80 transition">
      <td class="p-3.5 font-bold text-slate-500">#${v.id}</td>
      <td class="p-3.5">
        <span class="font-bold text-slate-900 block">${escapeHtml(v.name)}</span>
        <span class="text-[11px] text-slate-400">${escapeHtml(v.dimensions || '')} • ${escapeHtml(v.surface_type || '')}</span>
      </td>
      <td class="p-3.5">
        <span class="px-2 py-0.5 rounded bg-[#dcfce7] text-[#166534] font-semibold text-[10px]">${escapeHtml(v.sport_type_name)}</span>
      </td>
      <td class="p-3.5 text-slate-600 truncate max-w-xs">
        <span>${escapeHtml(v.address)}</span>
        <span class="block text-[10px] text-slate-400">${escapeHtml(v.district || '—')} район (${v.bank === 'left' ? 'левый берег' : 'правый берег'})</span>
      </td>
      <td class="p-3.5 text-[11px] text-slate-500">
        ${v.has_lighting ? '<span class="sb-badge sb-badge-neutral mr-1">Освещение</span>' : ''}
        ${v.has_fence ? '<span class="sb-badge sb-badge-neutral">Ограждение</span>' : ''}
      </td>
      <td class="p-3.5 font-bold text-slate-700 text-center">${v.total_bookings}</td>
      <td class="p-3.5">
        ${v.is_active
          ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">Активна</span>'
          : '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-500">Скрыта</span>'}
      </td>
      <td class="p-3.5 text-right whitespace-nowrap">
        <div class="flex items-center justify-end gap-1.5">
          <button onclick="openEditVenueModal(${v.id})" class="px-2.5 py-1 text-[11px] font-semibold bg-slate-100 hover:bg-[#dcfce7] text-slate-700 hover:text-[#166534] rounded-lg transition">
            Редактировать
          </button>
          <button onclick="toggleVenueActive(${v.id}, ${v.is_active})" class="px-2.5 py-1 text-[11px] font-semibold ${v.is_active ? 'bg-amber-50 hover:bg-amber-100 text-amber-700' : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700'} rounded-lg transition">
            ${v.is_active ? 'Деактивировать' : 'Активировать'}
          </button>
        </div>
      </td>
    </tr>
  `).join('');
}

async function toggleVenueActive(id, currentActive) {
  try {
    if (currentActive) {
      await api.delete(`/admin/venues/${id}`);
    } else {
      await api.put(`/admin/venues/${id}`, { is_active: true });
    }
    showSuccess('Статус площадки изменен');
    loadAdminVenues();
  } catch (err) {
    showError('Ошибка', err.error || 'Не удалось обновить статус площадки');
  }
}

// 3. ЗАГРУЗКА И УПРАВЛЕНИЕ БЛОКИРОВКАМИ НА РЕМОНТ
async function loadAdminBlocks() {
  const tbody = document.getElementById('admin-blocks-tbody');
  tbody.innerHTML = `<tr><td colspan="6" class="p-8 text-center text-slate-400 text-xs">Загрузка...</td></tr>`;

  try {
    const res = await api.get('/admin/blocks');
    cachedAdminBlocks = res.data || [];
    renderAdminBlocks();
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="6" class="p-8 text-center text-red-500 text-xs">${escapeHtml(err.error || 'Ошибка')}</td></tr>`;
  }
}

function renderAdminBlocks() {
  const tbody = document.getElementById('admin-blocks-tbody');
  updateSortIndicators('blocks');

  const blocks = sortAdminList(cachedAdminBlocks, 'blocks');
  if (blocks.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="p-8 text-center text-slate-400 text-xs">Активных блокировок нет</td></tr>`;
    return;
  }

  tbody.innerHTML = blocks.map(b => `
    <tr class="hover:bg-slate-50/80 transition">
      <td class="p-3.5 font-bold text-slate-500">#${b.id}</td>
      <td class="p-3.5">
        <span class="font-bold text-slate-900 block">${escapeHtml(b.venue_name)}</span>
        <span class="text-[11px] text-slate-400">${escapeHtml(b.venue_address)}</span>
      </td>
      <td class="p-3.5 whitespace-nowrap">
        <span class="font-semibold text-amber-800 block">${formatDateTime(b.start_at)}</span>
        <span class="text-[11px] text-slate-500">до ${formatDateTime(b.end_at)}</span>
      </td>
      <td class="p-3.5 font-semibold text-slate-800">${escapeHtml(b.reason)}</td>
      <td class="p-3.5 text-slate-500 text-[11px]">${escapeHtml(b.note || '—')}</td>
      <td class="p-3.5 text-right whitespace-nowrap">
        <button onclick="handleDeleteBlock(${b.id})" class="px-2.5 py-1 text-[11px] font-semibold bg-red-50 hover:bg-red-100 text-red-600 rounded-lg transition">
          Снять блокировку
        </button>
      </td>
    </tr>
  `).join('');
}

async function handleDeleteBlock(id) {
  const result = await showConfirm('Снять блокировку площадки?', 'Площадка снова станет доступна для бронирования школами.');
  if (result.isConfirmed) {
    try {
      await api.delete(`/admin/blocks/${id}`);
      showSuccess('Блокировка снята');
      loadAdminBlocks();
    } catch (err) {
      showError('Ошибка', err.error || 'Не удалось удалить блокировку');
    }
  }
}

// 4. ЗАГРУЗКА И РЕДАКТИРОВАНИЕ ПОЛЬЗОВАТЕЛЕЙ
async function loadAdminUsers() {
  const tbody = document.getElementById('admin-users-tbody');
  tbody.innerHTML = `<tr><td colspan="8" class="p-8 text-center text-slate-400 text-xs">Загрузка...</td></tr>`;

  try {
    const res = await api.get('/admin/users');
    cachedAdminUsers = res.data || [];
    renderAdminUsers();
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="8" class="p-8 text-center text-red-500 text-xs">${escapeHtml(err.error || 'Ошибка доступа к списку пользователей')}</td></tr>`;
  }
}

function renderAdminUsers() {
  const tbody = document.getElementById('admin-users-tbody');
  updateSortIndicators('users');

  const users = sortAdminList(cachedAdminUsers, 'users');
  if (users.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" class="p-8 text-center text-slate-400 text-xs">Пользователей не найдено</td></tr>`;
    return;
  }

  tbody.innerHTML = users.map(u => `
    <tr class="hover:bg-slate-50/80 transition">
      <td class="p-3.5 font-bold text-slate-500">#${u.id}</td>
      <td class="p-3.5 font-bold text-slate-900">${escapeHtml(u.full_name || [u.last_name, u.first_name, u.patronymic].filter(Boolean).join(' ') || 'Пользователь')}</td>
      <td class="p-3.5 text-slate-600">${escapeHtml(u.email)}</td>
      <td class="p-3.5 text-slate-500">${escapeHtml(u.phone || '—')}</td>
      <td class="p-3.5">
        <span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#dcfce7] text-[#166534]">
          ${escapeHtml(u.role_name)}
        </span>
      </td>
      <td class="p-3.5 text-slate-600">${escapeHtml(u.organization_name || '—')}</td>
      <td class="p-3.5 font-bold text-slate-800 text-center">${u.bookings_count}</td>
      <td class="p-3.5 text-right whitespace-nowrap">
        <div class="flex items-center justify-end gap-1.5">
          ${u.role_name === 'venue_manager' ? `
            <button onclick="openAssignVenuesModal(${u.id})" class="px-2.5 py-1 text-[11px] font-semibold bg-amber-50 hover:bg-amber-100 text-amber-800 rounded-lg transition">
              Площадки (${(u.managed_venue_ids || []).length})
            </button>
          ` : ''}
          <button onclick="openEditUserModal(${u.id})" class="px-2.5 py-1 text-[11px] font-semibold bg-slate-100 hover:bg-[#dcfce7] text-slate-700 hover:text-[#166534] rounded-lg transition">
            Редактировать
          </button>
        </div>
      </td>
    </tr>
  `).join('');
}

function openEditUserModal(userId) {
  const user = cachedAdminUsers.find(u => u.id === userId);
  if (!user) return;

  document.getElementById('edit-user-id').value = user.id;
  document.getElementById('edit-user-lastname').value = user.last_name || '';
  document.getElementById('edit-user-firstname').value = user.first_name || '';
  document.getElementById('edit-user-patronymic').value = user.patronymic || '';
  document.getElementById('edit-user-email').value = user.email || '';
  document.getElementById('edit-user-phone').value = user.phone || '';
  document.getElementById('edit-user-role').value = String(user.role_id || 1);
  document.getElementById('edit-user-org').value = user.organization_id ? String(user.organization_id) : '';

  document.getElementById('edit-user-modal').classList.remove('hidden');
}

function closeEditUserModal() {
  document.getElementById('edit-user-modal').classList.add('hidden');
}

// 5. ЖУРНАЛ ДЕЙСТВИЙ (ЛОГИ ДЛЯ ГА)
async function loadAdminLogs() {
  const tbody = document.getElementById('admin-logs-tbody');
  const countEl = document.getElementById('admin-logs-count');
  const actionFilter = document.getElementById('admin-filter-log-action')?.value || '';

  tbody.innerHTML = `<tr><td colspan="7" class="p-8 text-center text-slate-400 text-xs">Загрузка...</td></tr>`;

  try {
    const params = {};
    if (actionFilter) params.action = actionFilter;

    const res = await api.get('/admin/logs', { params });
    cachedAdminLogs = res.data || [];
    if (countEl) countEl.textContent = `Записей: ${cachedAdminLogs.length}`;
    renderAdminLogs();
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="7" class="p-8 text-center text-red-500 text-xs">${escapeHtml(err.error || 'Ошибка загрузки логов')}</td></tr>`;
  }
}

function renderAdminLogs() {
  const tbody = document.getElementById('admin-logs-tbody');
  updateSortIndicators('logs');

  const logs = sortAdminList(cachedAdminLogs, 'logs');
  if (logs.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" class="p-8 text-center text-slate-400 text-xs">Записей в журнале пока нет</td></tr>`;
    return;
  }

  const actionLabels = {
    update_booking_status: 'Статус брони',
    update_user: 'Редакт. пользователя',
    assign_venue_manager: 'Назначение управляющего',
    create_venue: 'Создана площадка',
    update_venue: 'Обновлена площадка',
    delete_venue: 'Скрыта площадка',
    create_block: 'Блокировка',
    update_block: 'Обновление блокировки',
    delete_block: 'Снятие блокировки',
  };

  tbody.innerHTML = logs.map(l => `
    <tr class="hover:bg-slate-50/80 transition">
      <td class="p-3.5 font-bold text-slate-500">#${l.id}</td>
      <td class="p-3.5 whitespace-nowrap text-slate-700">${formatDateTime(l.created_at)}</td>
      <td class="p-3.5">
        <span class="font-semibold text-slate-800 block">${escapeHtml(l.actor_full_name || 'Администратор')}</span>
        <span class="text-[11px] text-slate-400">${escapeHtml(l.actor_email || '—')}</span>
      </td>
      <td class="p-3.5">
        <span class="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold text-[10px]">
          ${escapeHtml(actionLabels[l.action] || l.action)}
        </span>
      </td>
      <td class="p-3.5 text-slate-600">${escapeHtml(l.entity_type)}${l.entity_id ? ` #${l.entity_id}` : ''}</td>
      <td class="p-3.5 text-slate-700 max-w-md">${escapeHtml(l.details || '—')}</td>
      <td class="p-3.5 text-slate-400 text-[11px] whitespace-nowrap">${escapeHtml(l.ip_address || '—')}</td>
    </tr>
  `).join('');
}

// 6. ОБРАЩЕНИЯ ОБРАТНОЙ СВЯЗИ
async function loadAdminFeedback() {
  const tbody = document.getElementById('admin-feedback-tbody');
  if (!tbody) return;
  tbody.innerHTML = `<tr><td colspan="5" class="p-8 text-center text-slate-400 text-xs">Загрузка...</td></tr>`;

  try {
    const res = await api.get('/admin/feedback');
    cachedAdminFeedback = res.data || [];
    if (cachedAdminFeedback.length === 0) {
      tbody.innerHTML = `<tr><td colspan="5" class="p-8 text-center text-slate-400 text-xs">Обращений пока нет</td></tr>`;
      return;
    }
    tbody.innerHTML = cachedAdminFeedback.map(f => `
      <tr class="hover:bg-slate-50/80 transition">
        <td class="p-3.5 font-bold text-slate-500">#${f.id}</td>
        <td class="p-3.5 whitespace-nowrap text-slate-700">${formatDateTime(f.created_at)}</td>
        <td class="p-3.5 font-semibold text-slate-900">${escapeHtml(f.name)}</td>
        <td class="p-3.5 text-slate-600">${escapeHtml(f.email)}</td>
        <td class="p-3.5 text-slate-700 max-w-lg">${escapeHtml(f.message)}</td>
      </tr>
    `).join('');
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="5" class="p-8 text-center text-red-500 text-xs">${escapeHtml(err.error || 'Ошибка загрузки обращений')}</td></tr>`;
  }
}

// ЗАГРУЗКА СПРАВОЧНИКОВ ДЛЯ МОДАЛОК
async function loadDictionariesForModals() {
  try {
    const res = await api.get('/auth/dictionaries');
    cachedSportTypes = res.data?.sport_types || [];
    cachedRoles = res.data?.roles || [];
    cachedOrganizations = res.data?.organizations || [];
    cachedDistricts = res.data?.districts || [];

    const sportSelect = document.getElementById('venue-new-sport');
    if (sportSelect) {
      sportSelect.innerHTML = cachedSportTypes.map(st => `<option value="${st.id}">${escapeHtml(st.name)}</option>`).join('');
    }

    const editSportSelect = document.getElementById('venue-edit-sport');
    if (editSportSelect) {
      editSportSelect.innerHTML = cachedSportTypes.map(st => `<option value="${st.id}">${escapeHtml(st.name)}</option>`).join('');
    }

    const editDistrictSelect = document.getElementById('venue-edit-district');
    if (editDistrictSelect) {
      editDistrictSelect.innerHTML = cachedDistricts.map(d => `<option value="${d.id}">${escapeHtml(d.name)} (${d.bank === 'left' ? 'левый' : 'правый'} берег)</option>`).join('');
    }

    const roleSelect = document.getElementById('edit-user-role');
    if (roleSelect) {
      roleSelect.innerHTML = cachedRoles.map(r => `<option value="${r.id}">${escapeHtml(r.name)} — ${escapeHtml(r.description || '')}</option>`).join('');
    }

    const orgSelect = document.getElementById('edit-user-org');
    if (orgSelect) {
      orgSelect.innerHTML = '<option value="">Без привязки к ОУ</option>' +
        cachedOrganizations.map(o => `<option value="${o.id}">${escapeHtml(o.name)}</option>`).join('');
    }
  } catch (e) {}
}

async function loadVenuesForModals() {
  try {
    const res = await api.get('/admin/venues');
    cachedVenues = res.data || [];
    const select = document.getElementById('block-venue-id');
    if (select) {
      select.innerHTML = cachedVenues.map(v => `<option value="${v.id}">${escapeHtml(v.name)}</option>`).join('');
    }
  } catch (e) {}
}

// МОДАЛКИ: ДОБАВЛЕНИЕ И РЕДАКТИРОВАНИЕ ПЛОЩАДКИ
function openCreateVenueModal() {
  document.getElementById('create-venue-modal').classList.remove('hidden');
}

function closeCreateVenueModal() {
  document.getElementById('create-venue-modal').classList.add('hidden');
}

async function openEditVenueModal(venueId) {
  try {
    const res = await api.get(`/venues/${venueId}`);
    const v = res.data;
    if (!v) return;

    document.getElementById('venue-edit-id').value = v.id;
    document.getElementById('venue-edit-name').value = v.name || '';
    document.getElementById('venue-edit-sport').value = String(v.sport_type_id || '');
    const matchedDistrict = cachedDistricts.find(d => d.name === v.district);
    if (matchedDistrict) {
      document.getElementById('venue-edit-district').value = String(matchedDistrict.id);
    }
    document.getElementById('venue-edit-address').value = v.address || '';
    document.getElementById('venue-edit-lat').value = v.latitude || '';
    document.getElementById('venue-edit-lng').value = v.longitude || '';
    document.getElementById('venue-edit-dimensions').value = v.dimensions || '';
    document.getElementById('venue-edit-surface').value = v.surface_type || '';
    document.getElementById('venue-edit-lighting').checked = !!v.has_lighting;
    document.getElementById('venue-edit-fence').checked = !!v.has_fence;
    document.getElementById('venue-edit-desc').value = v.description || '';
    document.getElementById('venue-edit-photos').value = (v.photos || []).map(p => p.photo_url).join('\n');
    document.getElementById('venue-edit-equipment').value = (v.equipment || [])
      .map(eq => `${eq.name} | ${eq.quantity} | ${eq.condition || 'Хорошее'}`)
      .join('\n');

    document.getElementById('edit-venue-modal').classList.remove('hidden');
  } catch (err) {
    showError('Ошибка загрузки', err.error || 'Не удалось загрузить данные площадки');
  }
}

function closeEditVenueModal() {
  document.getElementById('edit-venue-modal').classList.add('hidden');
}

// МОДАЛКА: НАЗНАЧЕНИЕ ПЛОЩАДОК УПРАВЛЯЮЩЕМУ
function openAssignVenuesModal(userId) {
  const user = cachedAdminUsers.find(u => u.id === userId);
  if (!user) return;

  document.getElementById('assign-user-id').value = user.id;
  document.getElementById('assign-user-label').textContent = `Управляющий: ${user.full_name || user.email}`;

  const assignedSet = new Set((user.managed_venue_ids || []).map(Number));
  const listEl = document.getElementById('assign-venues-list');
  listEl.innerHTML = cachedVenues.map(v => `
    <label class="flex items-center gap-2 p-1.5 rounded-lg hover:bg-white cursor-pointer">
      <input type="checkbox" class="assign-venue-checkbox w-4 h-4 text-[#16a34a] rounded" value="${v.id}" ${assignedSet.has(Number(v.id)) ? 'checked' : ''}>
      <span class="font-medium text-slate-800">#${v.id} — ${escapeHtml(v.name)}</span>
    </label>
  `).join('');

  document.getElementById('assign-venues-modal').classList.remove('hidden');
}

function closeAssignVenuesModal() {
  document.getElementById('assign-venues-modal').classList.add('hidden');
}

// МОДАЛКИ: БЛОКИРОВКА ПЛОЩАДКИ
function openCreateBlockModal() {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(8, 0, 0, 0);

  const tomorrowEnd = new Date(tomorrow);
  tomorrowEnd.setHours(16, 0, 0, 0);

  const formatLocal = (d) => {
    const offset = d.getTimezoneOffset() * 60000;
    return new Date(d.getTime() - offset).toISOString().slice(0, 16);
  };

  document.getElementById('block-start-at').value = formatLocal(tomorrow);
  document.getElementById('block-end-at').value = formatLocal(tomorrowEnd);

  document.getElementById('create-block-modal').classList.remove('hidden');
}

function closeCreateBlockModal() {
  document.getElementById('create-block-modal').classList.add('hidden');
}

// НАСТРОЙКА ОБРАБОТЧИКОВ ФОРМ МОДАЛОК
function setupAdminForms() {
  // Редактирование пользователя
  document.getElementById('edit-user-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const userId = document.getElementById('edit-user-id').value;
    const orgVal = document.getElementById('edit-user-org').value;

    const payload = {
      last_name: document.getElementById('edit-user-lastname').value.trim(),
      first_name: document.getElementById('edit-user-firstname').value.trim(),
      patronymic: document.getElementById('edit-user-patronymic').value.trim() || null,
      email: document.getElementById('edit-user-email').value.trim(),
      phone: document.getElementById('edit-user-phone').value.trim() || null,
      role_id: parseInt(document.getElementById('edit-user-role').value, 10),
      organization_id: orgVal ? parseInt(orgVal, 10) : null,
    };

    const btn = document.getElementById('edit-user-btn');
    btn.disabled = true;

    try {
      await api.patch(`/admin/users/${userId}`, payload);
      closeEditUserModal();
      showSuccess('Пользователь обновлён', 'Изменения сохранены в базе данных.');
      loadAdminUsers();
    } catch (err) {
      showError('Ошибка сохранения', err.error || 'Не удалось обновить пользователя');
    } finally {
      btn.disabled = false;
    }
  });

  // Создание площадки
  document.getElementById('create-venue-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const payload = {
      name: document.getElementById('venue-new-name').value.trim(),
      bank: document.getElementById('venue-new-bank').value,
      district: document.getElementById('venue-new-district').value.trim(),
      sport_type_id: parseInt(document.getElementById('venue-new-sport').value, 10),
      dimensions: document.getElementById('venue-new-dimensions').value.trim(),
      address: document.getElementById('venue-new-address').value.trim(),
      latitude: parseFloat(document.getElementById('venue-new-lat').value),
      longitude: parseFloat(document.getElementById('venue-new-lng').value),
      surface_type: document.getElementById('venue-new-surface').value.trim(),
      has_lighting: document.getElementById('venue-new-lighting').checked,
      has_fence: document.getElementById('venue-new-fence').checked,
      photos: [document.getElementById('venue-new-photo').value.trim()],
      description: document.getElementById('venue-new-desc').value.trim(),
    };

    const btn = document.getElementById('create-venue-btn');
    btn.disabled = true;

    try {
      await api.post('/admin/venues', payload);
      closeCreateVenueModal();
      showSuccess('Площадка добавлена', 'Объект успешно внесен в каталог и доступен на интерактивной карте.');
      await loadVenuesForModals();
      loadAdminVenues();
    } catch (err) {
      showError('Ошибка создания', err.error || 'Не удалось создать спортивную площадку');
    } finally {
      btn.disabled = false;
    }
  });

  // Создание блокировки на ремонт
  document.getElementById('create-block-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const venue_id = parseInt(document.getElementById('block-venue-id').value, 10);
    const start_at = new Date(document.getElementById('block-start-at').value).toISOString();
    const end_at = new Date(document.getElementById('block-end-at').value).toISOString();
    const reason = document.getElementById('block-reason').value.trim();
    const note = document.getElementById('block-note').value.trim();

    const btn = document.getElementById('create-block-btn');
    btn.disabled = true;

    try {
      await api.post('/admin/blocks', {
        venue_id,
        start_at,
        end_at,
        reason,
        note,
      });

      closeCreateBlockModal();
      showSuccess('Блокировка установлена', 'Площадка заблокирована на указанный период.');
      loadAdminBlocks();
    } catch (err) {
      showError('Конфликт блокировки', err.error || 'Не удалось установить блокировку (возможно, на этот период уже есть активные брони).');
    } finally {
      btn.disabled = false;
    }
  });

  // Редактирование площадки
  document.getElementById('edit-venue-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const venueId = document.getElementById('venue-edit-id').value;
    const photos = document.getElementById('venue-edit-photos').value
      .split('\n')
      .map(s => s.trim())
      .filter(Boolean);
    const equipment = document.getElementById('venue-edit-equipment').value
      .split('\n')
      .map(line => line.trim())
      .filter(Boolean)
      .map(line => {
        const [name, qty, condition] = line.split('|').map(s => s.trim());
        return { name, quantity: parseInt(qty, 10) || 1, condition: condition || 'Хорошее' };
      })
      .filter(item => item.name);

    const payload = {
      name: document.getElementById('venue-edit-name').value.trim(),
      sport_type_id: parseInt(document.getElementById('venue-edit-sport').value, 10),
      district_id: parseInt(document.getElementById('venue-edit-district').value, 10),
      address: document.getElementById('venue-edit-address').value.trim(),
      latitude: parseFloat(document.getElementById('venue-edit-lat').value),
      longitude: parseFloat(document.getElementById('venue-edit-lng').value),
      dimensions: document.getElementById('venue-edit-dimensions').value.trim(),
      surface_type: document.getElementById('venue-edit-surface').value.trim(),
      has_lighting: document.getElementById('venue-edit-lighting').checked,
      has_fence: document.getElementById('venue-edit-fence').checked,
      description: document.getElementById('venue-edit-desc').value.trim(),
      photos,
      equipment,
    };

    const btn = document.getElementById('edit-venue-btn');
    btn.disabled = true;

    try {
      await api.put(`/admin/venues/${venueId}`, payload);
      closeEditVenueModal();
      showSuccess('Площадка обновлена', 'Изменения сохранены.');
      await loadVenuesForModals();
      loadAdminVenues();
    } catch (err) {
      showError('Ошибка сохранения', err.error || 'Не удалось обновить площадку');
    } finally {
      btn.disabled = false;
    }
  });

  // Назначение площадок управляющему
  document.getElementById('assign-venues-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const userId = document.getElementById('assign-user-id').value;
    const venue_ids = Array.from(document.querySelectorAll('.assign-venue-checkbox:checked'))
      .map(cb => parseInt(cb.value, 10));

    const btn = document.getElementById('assign-venues-btn');
    btn.disabled = true;

    try {
      await api.put(`/admin/users/${userId}/venues`, { venue_ids });
      closeAssignVenuesModal();
      showSuccess('Назначения сохранены', 'Список закрепленных площадок обновлён.');
      loadAdminUsers();
    } catch (err) {
      showError('Ошибка сохранения', err.error || 'Не удалось сохранить назначения');
    } finally {
      btn.disabled = false;
    }
  });
}
