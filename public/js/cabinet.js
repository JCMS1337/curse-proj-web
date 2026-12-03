/**
 * Модуль личного кабинета преподавателя / представителя школы.
 */

let allBookings = [];
let currentTab = 'upcoming'; // 'upcoming' или 'history'

document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAuth()) return;

  renderUserProfile();
  setupTabs();
  setupRescheduleForm();
  setupProfileForm();
  setupPasswordForm();
  await loadMyBookings();
});

// Отображение данных профиля
function renderUserProfile() {
  const user = getUser();
  if (!user) return;

  const fullName = user.full_name || [user.last_name, user.first_name, user.patronymic].filter(Boolean).join(' ');
  document.getElementById('user-name').textContent = fullName;
  document.getElementById('user-org').textContent = user.organization_name || 'Муниципальное учреждение';
  document.getElementById('user-email').textContent = user.email;
  document.getElementById('user-phone').textContent = user.phone || 'Телефон не указан';

  // Инициалы из первых букв фамилии и имени
  let initials = 'СП';
  if (user.last_name && user.first_name) {
    initials = (user.last_name[0] + user.first_name[0]).toUpperCase();
  } else if (fullName) {
    const parts = fullName.trim().split(/\s+/);
    initials = parts.length > 1 ? (parts[0][0] + parts[1][0]).toUpperCase() : fullName.slice(0, 2).toUpperCase();
  }
  document.getElementById('user-avatar-initials').textContent = initials;

  const roleTitles = {
    teacher: 'Учитель физкультуры / Тренер',
    school_admin: 'Администрация школы',
    venue_manager: 'Управляющий спортплощадками',
    admin: 'Системный администратор',
  };
  document.getElementById('user-role-badge').textContent = roleTitles[user.role_name] || user.role_name;
}

// Настройка переключателя вкладок
function setupTabs() {
  const tabUpcoming = document.getElementById('tab-upcoming');
  const tabHistory = document.getElementById('tab-history');

  tabUpcoming?.addEventListener('click', () => switchTab('upcoming'));
  tabHistory?.addEventListener('click', () => switchTab('history'));
}

function switchTab(tab) {
  currentTab = tab;
  const tabUpcoming = document.getElementById('tab-upcoming');
  const tabHistory = document.getElementById('tab-history');

  if (tab === 'upcoming') {
    tabUpcoming.className = 'pb-3 text-sm font-bold text-[#16a34a] border-b-2 border-[#16a34a] transition flex items-center gap-2';
    tabHistory.className = 'pb-3 text-sm font-medium text-slate-500 hover:text-slate-800 transition flex items-center gap-2';
  } else {
    tabHistory.className = 'pb-3 text-sm font-bold text-[#16a34a] border-b-2 border-[#16a34a] transition flex items-center gap-2';
    tabUpcoming.className = 'pb-3 text-sm font-medium text-slate-500 hover:text-slate-800 transition flex items-center gap-2';
  }

  renderBookingsList();
}

// Загрузка списка бронирований текущего пользователя
async function loadMyBookings() {
  const loading = document.getElementById('bookings-loading');
  const container = document.getElementById('bookings-container');
  const emptyState = document.getElementById('empty-state');

  try {
    loading?.classList.remove('hidden');
    container?.classList.add('hidden');
    emptyState?.classList.add('hidden');

    const res = await api.get('/bookings/my');
    allBookings = res.data || [];

    updateCounters();
    renderBookingsList();
  } catch (err) {
    showError('Ошибка загрузки', 'Не удалось загрузить историю бронирований');
  } finally {
    loading?.classList.add('hidden');
    container?.classList.remove('hidden');
  }
}

// Обновление счетчиков вкладок
function updateCounters() {
  const now = new Date();
  const upcomingCount = allBookings.filter(b => b.status === 'confirmed' && new Date(b.end_at) > now).length;
  const historyCount = allBookings.filter(b => b.status === 'cancelled' || new Date(b.end_at) <= now).length;

  const countUpcomingEl = document.getElementById('count-upcoming');
  const countHistoryEl = document.getElementById('count-history');
  if (countUpcomingEl) countUpcomingEl.textContent = upcomingCount;
  if (countHistoryEl) countHistoryEl.textContent = historyCount;
}

// Отрисовка списка броней текущей вкладки
function renderBookingsList() {
  const container = document.getElementById('bookings-container');
  const emptyState = document.getElementById('empty-state');
  if (!container) return;

  const now = new Date();
  const filtered = allBookings.filter(b => {
    const isUpcoming = b.status === 'confirmed' && new Date(b.end_at) > now;
    return currentTab === 'upcoming' ? isUpcoming : !isUpcoming;
  });

  if (filtered.length === 0) {
    container.innerHTML = '';
    emptyState?.classList.remove('hidden');
    return;
  }

  emptyState?.classList.add('hidden');

  container.innerHTML = filtered.map(b => {
    const startDate = new Date(b.start_at);
    const endDate = new Date(b.end_at);
    const dateFormatted = startDate.toLocaleDateString('ru-RU', {
      weekday: 'short',
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });
    const timeFormatted = `${startDate.toTimeString().slice(0, 5)} - ${endDate.toTimeString().slice(0, 5)}`;

    const isPast = endDate <= now;
    const isCancelled = b.status === 'cancelled';

    let statusBadge = '';
    if (isCancelled) {
      statusBadge = '<span class="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-rose-100 text-rose-700">Отменено</span>';
    } else if (isPast) {
      statusBadge = '<span class="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-slate-100 text-slate-600">Завершено</span>';
    } else {
      statusBadge = '<span class="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-emerald-100 text-emerald-800">Подтверждено</span>';
    }

    const photoUrl = b.venue_photo_url || '/img/hero-banner.svg';

    return `
      <div class="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm hover:shadow transition flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div class="flex items-start gap-4">
          <img src="${escapeHtml(photoUrl)}" alt="${escapeHtml(b.venue_name)}" class="w-20 h-20 rounded-xl object-cover border border-slate-100 flex-shrink-0">
          <div>
            <div class="flex items-center gap-2 flex-wrap">
              <h3 class="font-bold text-slate-900 text-base">${escapeHtml(b.venue_name)}</h3>
              ${statusBadge}
            </div>
            <p class="text-xs text-slate-500 mt-1 flex items-center gap-1.5">
              <svg class="w-3.5 h-3.5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
              ${escapeHtml(b.venue_address)} (${escapeHtml(b.sport_type_name)})
            </p>
            <div class="flex items-center gap-4 text-xs font-medium text-slate-700 mt-2.5">
              <span class="flex items-center gap-1 text-[#166534]">
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
                ${dateFormatted}
              </span>
              <span>•</span>
              <span class="flex items-center gap-1 text-slate-800">
                <svg class="w-3.5 h-3.5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                ${timeFormatted}
              </span>
            </div>
            <p class="text-xs text-slate-500 mt-1.5">
              <span class="font-semibold text-slate-600">Цель:</span> ${escapeHtml(b.purpose)} (${b.participants_count} участников)
            </p>
          </div>
        </div>

        <div class="flex items-center gap-2 self-end md:self-center">
          ${!isPast && !isCancelled ? `
            <button onclick="openRescheduleModal(${b.id}, '${b.start_at}', '${b.end_at}')" class="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl transition">
              Перенести
            </button>
            <button onclick="cancelBooking(${b.id})" class="px-3.5 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold rounded-xl transition">
              Отменить
            </button>
          ` : `
            <a href="/venue.html?id=${b.venue_id}" class="px-4 py-2 bg-slate-50 hover:bg-slate-100 text-slate-600 border border-slate-200 text-xs font-semibold rounded-xl transition">
              Страница площадки
            </a>
          `}
        </div>
      </div>
    `;
  }).join('');
}

// Отмена бронирования
async function cancelBooking(id) {
  const confirmed = await showConfirm(
    'Отмена бронирования',
    'Вы уверены, что хотите отменить эту бронь? Слот станет доступен другим школам.'
  );

  if (!confirmed) return;

  try {
    await api.delete(`/bookings/${id}`);
    showSuccess('Бронь отменена', 'Бронирование успешно отменено.');
    await loadMyBookings();
  } catch (err) {
    showError('Ошибка отмены', err.error || 'Не удалось отменить бронирование');
  }
}

// Открытие модального окна переноса
function openRescheduleModal(bookingId, startAtIso, endAtIso) {
  document.getElementById('reschedule-booking-id').value = bookingId;

  const startDate = new Date(startAtIso);
  const endDate = new Date(endAtIso);

  const yyyy = startDate.getFullYear();
  const mm = String(startDate.getMonth() + 1).padStart(2, '0');
  const dd = String(startDate.getDate()).padStart(2, '0');

  document.getElementById('reschedule-date').value = `${yyyy}-${mm}-${dd}`;
  document.getElementById('reschedule-start').value = startDate.toTimeString().slice(0, 5);
  document.getElementById('reschedule-end').value = endDate.toTimeString().slice(0, 5);

  document.getElementById('reschedule-modal').classList.remove('hidden');
}

function closeRescheduleModal() {
  document.getElementById('reschedule-modal').classList.add('hidden');
}

// Сохранение нового времени переноса
function setupRescheduleForm() {
  document.getElementById('reschedule-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const id = document.getElementById('reschedule-booking-id').value;
    const dateStr = document.getElementById('reschedule-date').value;
    const startStr = document.getElementById('reschedule-start').value;
    const endStr = document.getElementById('reschedule-end').value;

    const startAt = new Date(`${dateStr}T${startStr}:00`).toISOString();
    const endAt = new Date(`${dateStr}T${endStr}:00`).toISOString();

    if (new Date(endAt) <= new Date(startAt)) {
      showError('Некорректное время', 'Время окончания должно быть позже времени начала');
      return;
    }

    const btn = document.getElementById('reschedule-submit-btn');
    btn.disabled = true;
    btn.textContent = 'Проверка слота...';

    try {
      await api.patch(`/bookings/${id}`, {
        start_at: startAt,
        end_at: endAt,
      });

      closeRescheduleModal();
      showSuccess('Время изменено', 'Бронирование успешно перенесено на новую дату и время.');
      await loadMyBookings();
    } catch (err) {
      showError('Конфликт времени', err.error || 'Не удалось перенести бронирование.');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Сохранить новое время';
    }
  });
}

// --- УПРАВЛЕНИЕ ПРОФИЛЕМ ПОЛЬЗОВАТЕЛЯ ---

async function openProfileModal() {
  const user = getUser();
  if (!user) return;

  document.getElementById('profile-email').value = user.email || '';
  document.getElementById('profile-lastname').value = user.last_name || '';
  document.getElementById('profile-firstname').value = user.first_name || '';
  document.getElementById('profile-patronymic').value = user.patronymic || '';
  document.getElementById('profile-phone').value = user.phone || '';

  // Загрузка организаций из справочника GET /api/auth/dictionaries
  const orgSelect = document.getElementById('profile-organization');
  orgSelect.innerHTML = '<option value="">Без привязки к ОУ (частный тренер)</option>';
  try {
    const dicts = await api.get('/auth/dictionaries');
    if (dicts.data && dicts.data.organizations) {
      dicts.data.organizations.forEach(org => {
        const opt = document.createElement('option');
        opt.value = org.id;
        opt.textContent = `${org.name} (${org.address})`;
        if (user.organization_id && Number(user.organization_id) === Number(org.id)) {
          opt.selected = true;
        }
        orgSelect.appendChild(opt);
      });
    }
  } catch (err) {
    console.error('Ошибка загрузки учреждений:', err);
  }

  document.getElementById('profile-modal').classList.remove('hidden');
}

function closeProfileModal() {
  document.getElementById('profile-modal').classList.add('hidden');
}

function setupProfileForm() {
  document.getElementById('profile-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const lastName = document.getElementById('profile-lastname').value.trim();
    const firstName = document.getElementById('profile-firstname').value.trim();
    const patronymic = document.getElementById('profile-patronymic').value.trim();
    const phone = document.getElementById('profile-phone').value.trim();
    const orgVal = document.getElementById('profile-organization').value;
    const organizationId = orgVal ? parseInt(orgVal, 10) : null;

    if (!lastName || !firstName) {
      showError('Ошибка валидации', 'Фамилия и имя обязательны для заполнения');
      return;
    }

    const btn = document.getElementById('profile-submit-btn');
    btn.disabled = true;
    btn.textContent = 'Сохранение...';

    try {
      const res = await api.patch('/auth/profile', {
        last_name: lastName,
        first_name: firstName,
        patronymic: patronymic || null,
        phone: phone || null,
        organization_id: organizationId,
      });

      const updatedUser = res.data.user;
      const currentToken = getToken();
      setAuth(currentToken, updatedUser);

      closeProfileModal();
      renderUserProfile();
      updateNavigation();
      showSuccess('Успешно', 'Данные профиля успешно сохранены');
    } catch (err) {
      showError('Ошибка сохранения', err.error || 'Не удалось обновить профиль');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Сохранить';
    }
  });
}

// --- СМЕНА ПАРОЛЯ ---

function openPasswordModal() {
  document.getElementById('pass-current').value = '';
  document.getElementById('pass-new').value = '';
  document.getElementById('pass-confirm').value = '';
  const errBox = document.getElementById('password-error-msg');
  if (errBox) {
    errBox.textContent = '';
    errBox.classList.add('hidden');
  }
  document.getElementById('password-modal').classList.remove('hidden');
}

function closePasswordModal() {
  document.getElementById('password-modal').classList.add('hidden');
}

function setupPasswordForm() {
  document.getElementById('password-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const currentPassword = document.getElementById('pass-current').value;
    const newPassword = document.getElementById('pass-new').value;
    const confirmPassword = document.getElementById('pass-confirm').value;
    const errBox = document.getElementById('password-error-msg');

    if (errBox) {
      errBox.textContent = '';
      errBox.classList.add('hidden');
    }

    if (!currentPassword) {
      if (errBox) {
        errBox.textContent = 'Введите текущий пароль';
        errBox.classList.remove('hidden');
      }
      return;
    }

    if (newPassword.length < 6) {
      if (errBox) {
        errBox.textContent = 'Новый пароль должен содержать не менее 6 символов';
        errBox.classList.remove('hidden');
      }
      return;
    }

    if (newPassword !== confirmPassword) {
      if (errBox) {
        errBox.textContent = 'Новый пароль и подтверждение не совпадают';
        errBox.classList.remove('hidden');
      }
      return;
    }

    if (newPassword === currentPassword) {
      if (errBox) {
        errBox.textContent = 'Новый пароль не должен совпадать с текущим';
        errBox.classList.remove('hidden');
      }
      return;
    }

    const btn = document.getElementById('password-submit-btn');
    btn.disabled = true;
    btn.textContent = 'Смена пароля...';

    try {
      await api.patch('/auth/password', {
        current_password: currentPassword,
        new_password: newPassword,
      });

      closePasswordModal();
      showSuccess('Пароль изменен', 'Ваш пароль успешно обновлен');
    } catch (err) {
      const msg = err.error || 'Не удалось сменить пароль';
      if (errBox) {
        errBox.textContent = msg;
        errBox.classList.remove('hidden');
      }
      showError('Ошибка смены пароля', msg);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Сохранить';
    }
  });
}
