/**
 * Клиентский модуль API и авторизации.
 * Предоставляет настроенный экземпляр Axios с автоматической подстановкой JWT токена,
 * вспомогательные методы проверки авторизации и отображения уведомлений SweetAlert2.
 */

// Базовый URL для запросов к REST API
const API_BASE = '/api';

// Экземпляр Axios
const api = axios.create({
  baseURL: API_BASE,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Перехватчик запросов: добавление токена авторизации
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('sport_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Перехватчик ответов: перехват 401 и единая обработка ошибок
api.interceptors.response.use(
  (response) => response.data,
  (error) => {
    if (error.response) {
      // Истек токен или неавторизован
      if (error.response.status === 401) {
        const isAuthPage = window.location.pathname.includes('login.html');
        if (!isAuthPage && (window.location.pathname.includes('cabinet.html') || window.location.pathname.includes('admin.html'))) {
          clearAuth();
          window.location.href = '/login.html?redirect=' + encodeURIComponent(window.location.pathname);
        }
      }
      return Promise.reject(error.response.data || error.response);
    }
    return Promise.reject({ error: 'Сервер недоступен. Проверьте подключение к сети.' });
  }
);

// Управление состоянием авторизации в localStorage
function setAuth(token, user) {
  localStorage.setItem('sport_token', token);
  localStorage.setItem('sport_user', JSON.stringify(user));
}

function getToken() {
  return localStorage.getItem('sport_token');
}

function getUser() {
  const userStr = localStorage.getItem('sport_user');
  if (!userStr) return null;
  try {
    return JSON.parse(userStr);
  } catch (e) {
    return null;
  }
}

function clearAuth() {
  localStorage.removeItem('sport_token');
  localStorage.removeItem('sport_user');
}

function isAuthenticated() {
  return !!getToken();
}

function hasRole(...roles) {
  const user = getUser();
  return user && roles.includes(user.role_name);
}

// Защита страницы (редирект неавторизованных)
function requireAuth(allowedRoles = []) {
  if (!isAuthenticated()) {
    window.location.href = '/login.html?redirect=' + encodeURIComponent(window.location.pathname + window.location.search);
    return false;
  }

  if (allowedRoles.length > 0 && !hasRole(...allowedRoles)) {
    Swal.fire({
      ...SWAL_BASE_CONFIG,
      icon: 'error',
      title: 'Доступ ограничен',
      text: 'У вашей учетной записи нет прав для просмотра данной страницы.',
      confirmButtonText: 'На главную',
    }).then(() => {
      window.location.href = '/index.html';
    });
    return false;
  }

  return true;
}

// Общая конфигурация уведомлений SweetAlert2
const SWAL_BASE_CONFIG = {
  buttonsStyling: false,
  showClass: { popup: '' },
  hideClass: { popup: '' },
  customClass: {
    popup: 'sb-swal-popup',
    title: 'sb-swal-title',
    htmlContainer: 'sb-swal-html',
    confirmButton: 'sb-swal-confirm',
    cancelButton: 'sb-swal-cancel',
  },
};

// Уведомления через SweetAlert2
function showSuccess(title, text = '') {
  return Swal.fire({
    ...SWAL_BASE_CONFIG,
    icon: 'success',
    title,
    text,
    timer: 2500,
    showConfirmButton: false,
  });
}

function showError(title, text = '') {
  return Swal.fire({
    ...SWAL_BASE_CONFIG,
    icon: 'error',
    title,
    text,
    confirmButtonText: 'Понятно',
  });
}

function showConfirm(title, text = '', confirmText = 'Подтвердить') {
  return Swal.fire({
    ...SWAL_BASE_CONFIG,
    icon: 'warning',
    title,
    text,
    showCancelButton: true,
    confirmButtonText: confirmText,
    cancelButtonText: 'Отмена',
  });
}

// Инициализация выдвижного меню на узких экранах
function setupMobileMenu() {
  const btn = document.getElementById('mobile-menu-btn');
  const drawer = document.getElementById('mobile-menu-drawer');
  const closeBtn = document.getElementById('mobile-menu-close');
  const backdrop = document.getElementById('mobile-menu-backdrop');

  if (!btn || !drawer) return;

  const openDrawer = () => {
    drawer.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  };

  const closeDrawer = () => {
    drawer.classList.add('hidden');
    document.body.style.overflow = '';
  };

  if (!btn.dataset.bound) {
    btn.addEventListener('click', openDrawer);
    closeBtn?.addEventListener('click', closeDrawer);
    backdrop?.addEventListener('click', closeDrawer);
    drawer.querySelectorAll('a').forEach(link => {
      link.addEventListener('click', closeDrawer);
    });
    btn.dataset.bound = '1';
  }
}

// Обновление навигационной панели на страницах
function updateNavigation() {
  const user = getUser();
  const navAuthContainer = document.getElementById('nav-auth-container');
  const mobileAuthContainer = document.getElementById('mobile-nav-auth-container');
  const adminNavLink = document.getElementById('nav-admin-link');
  const cabinetNavLink = document.getElementById('nav-cabinet-link');
  const mobileAdminLink = document.getElementById('mobile-nav-admin-link');
  const mobileCabinetLink = document.getElementById('mobile-nav-cabinet-link');

  const isAdminOrManager = user && (user.role_name === 'admin' || user.role_name === 'venue_manager');

  [adminNavLink, mobileAdminLink].forEach(el => {
    if (!el) return;
    el.classList.toggle('hidden', !isAdminOrManager);
  });

  [cabinetNavLink, mobileCabinetLink].forEach(el => {
    if (!el) return;
    el.classList.toggle('hidden', !user);
  });

  if (navAuthContainer) {
    if (user) {
      const roleBadges = {
        teacher: 'bg-[#DCFCE7] text-[#166534]',
        school_admin: 'bg-[#DCFCE7] text-[#166534]',
        venue_manager: 'bg-[#FEF3C7] text-[#B45309]',
        admin: 'bg-[#166534] text-white',
      };
      const roleTitles = {
        teacher: 'Учитель',
        school_admin: 'Администрация школы',
        venue_manager: 'Управляющий',
        admin: 'Администратор',
      };

      const badgeClass = roleBadges[user.role_name] || 'bg-[#F3F4F6] text-[#6B7280]';
      const roleTitle = roleTitles[user.role_name] || user.role_name;

      navAuthContainer.innerHTML = `
        <div class="flex items-center gap-3">
          <a href="/cabinet.html" class="hidden sm:flex flex-col text-right hover:opacity-80 transition">
            <span class="text-sm font-medium text-[#1A1A1A] leading-tight">${escapeHtml(user.full_name)}</span>
            <span class="text-xs text-[#6B7280]">${escapeHtml(user.organization_name || 'Муниципалитет')}</span>
          </a>
          <span class="hidden sm:inline-flex px-2.5 py-1 text-xs font-medium rounded-full ${badgeClass}">${roleTitle}</span>
          <button id="logout-btn" class="min-h-[40px] min-w-[40px] inline-flex items-center justify-center text-[#6B7280] hover:text-[#B91C1C] hover:bg-[#FEF2F2] rounded-xl transition" title="Выйти из системы">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
            </svg>
          </button>
        </div>
      `;

      document.getElementById('logout-btn')?.addEventListener('click', () => {
        clearAuth();
        showSuccess('Вы вышли из системы').then(() => {
          window.location.href = '/index.html';
        });
      });
    } else {
      navAuthContainer.innerHTML = `
        <div class="hidden sm:flex items-center gap-2">
          <a href="/login.html" class="px-4 min-h-[40px] inline-flex items-center justify-center text-sm font-medium text-[#1A1A1A] bg-[#F3F4F6] hover:bg-[#E5E7EB] rounded-xl transition">Войти</a>
          <a href="/login.html?tab=register" class="px-4 min-h-[40px] inline-flex items-center justify-center text-sm font-medium text-white bg-[#16A34A] hover:bg-[#15803D] rounded-xl transition">Регистрация</a>
        </div>
      `;
    }
  }

  if (mobileAuthContainer) {
    if (user) {
      mobileAuthContainer.innerHTML = `
        <div class="pt-4 border-t border-[#E5E7EB] space-y-3">
          <div>
            <div class="text-sm font-semibold text-[#1A1A1A]">${escapeHtml(user.full_name)}</div>
            <div class="text-xs text-[#6B7280]">${escapeHtml(user.organization_name || 'Муниципалитет')}</div>
          </div>
          <button id="mobile-logout-btn" class="w-full min-h-[48px] px-4 text-sm font-semibold text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-xl transition">
            Выйти из системы
          </button>
        </div>
      `;
      document.getElementById('mobile-logout-btn')?.addEventListener('click', () => {
        clearAuth();
        window.location.href = '/index.html';
      });
    } else {
      mobileAuthContainer.innerHTML = `
        <div class="pt-4 border-t border-[#E5E7EB] flex flex-col gap-2">
          <a href="/login.html" class="w-full min-h-[48px] inline-flex items-center justify-center text-sm font-semibold text-[#1A1A1A] bg-[#F3F4F6] rounded-xl">Войти</a>
          <a href="/login.html?tab=register" class="w-full min-h-[48px] inline-flex items-center justify-center text-sm font-semibold text-white bg-[#16A34A] rounded-xl">Регистрация</a>
        </div>
      `;
    }
  }

  setupMobileMenu();
}

// Экранирование HTML для предотвращения XSS
function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// Форматирование даты и времени на русском языке
function formatDateTime(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  return d.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDate(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  return d.toLocaleDateString('ru-RU', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

function formatTime(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  return d.toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

// Инициализация навигации при загрузке документа
document.addEventListener('DOMContentLoaded', updateNavigation);
