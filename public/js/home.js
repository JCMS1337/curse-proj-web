/**
 * Скрипт главной страницы SportBook.
 * Реализует:
 * - Загрузку 5 тематических блоков по видам спорта (по 3 карточки в каждом);
 * - Конфигурацию и отображение контактной информации;
 * - Валидацию и отправку формы обратной связи;
 * - Поисковую строку первого экрана.
 */

// Конфигурационный объект контактов (легко найти и изменить в одном месте)
const CONTACTS = {
  phone: '+7 (383) 227-40-00',
  supportEmail: 'support@sportbook.nsk.ru',
  deptEmail: 'sport@admnsk.ru',
  address: 'г. Новосибирск, Красный проспект, 34',
  department: 'Департамент физической культуры и спорта мэрии города Новосибирска',
  schedule: 'Понедельник – Пятница: 09:00 – 18:00 (обед 13:00 – 14:00)',
  reception: 'Приемная комиссия: каб. 214'
};

// 5 видов спорта с описаниями
const SPORT_BLOCKS = [
  {
    id: 1,
    title: 'Футбол',
    slug: 'football',
    description: 'Футбольные поля стандартных размеров и мини-футбольные площадки с профессиональной искусственной травой, мачтовым освещением и ограждением.',
    fallbackPhoto: '/img/venues/football/1.svg'
  },
  {
    id: 2,
    title: 'Баскетбол',
    slug: 'basketball',
    description: 'Специализированные площадки с безопасными фермами, антивандальными кольцами и амортизирующим полиуретановым покрытием для школьных секций.',
    fallbackPhoto: '/img/venues/basketball/1.svg'
  },
  {
    id: 3,
    title: 'Волейбол',
    slug: 'volleyball',
    description: 'Открытые площадки с регулируемыми стойками, сетками и песчаным или резиновым покрытием для регулярных тренировок и школьных спартакиад.',
    fallbackPhoto: '/img/venues/volleyball/1.svg'
  },
  {
    id: 4,
    title: 'Универсальная площадка',
    slug: 'universal',
    description: 'Многофункциональные спортивные комплексы с комбинированной разметкой для футбола, баскетбола и волейбола с круговым защитным ограждением.',
    fallbackPhoto: '/img/venues/universal/1.svg'
  },
  {
    id: 5,
    title: 'Легкая атлетика',
    slug: 'athletics',
    description: 'Стадионы с круговыми и прямыми беговыми дорожками (тартан/резина), прыжковыми ямами, турниками и гимнастическим оборудованием для сдачи норм ГТО.',
    fallbackPhoto: '/img/venues/athletics/1.svg'
  }
];

document.addEventListener('DOMContentLoaded', async () => {
  renderContacts();
  setupSearch();
  setupFeedbackForm();
  setCurrentYear();
  await loadSportBlocks();
});

// Отображение контактов из конфигурационного объекта в DOM
function renderContacts() {
  const phoneEl = document.getElementById('contact-phone');
  const supportEmailEl = document.getElementById('contact-support-email');
  const deptEmailEl = document.getElementById('contact-dept-email');
  const addressEl = document.getElementById('contact-address');
  const deptEl = document.getElementById('contact-dept');
  const scheduleEl = document.getElementById('contact-schedule');
  const footerPhoneEl = document.getElementById('footer-phone');
  const footerAddressEl = document.getElementById('footer-address');

  if (phoneEl) {
    phoneEl.textContent = CONTACTS.phone;
    phoneEl.href = `tel:${CONTACTS.phone.replace(/[^+\d]/g, '')}`;
  }
  if (supportEmailEl) {
    supportEmailEl.textContent = CONTACTS.supportEmail;
    supportEmailEl.href = `mailto:${CONTACTS.supportEmail}`;
  }
  if (deptEmailEl) {
    deptEmailEl.textContent = CONTACTS.deptEmail;
    deptEmailEl.href = `mailto:${CONTACTS.deptEmail}`;
  }
  if (addressEl) addressEl.textContent = CONTACTS.address;
  if (deptEl) deptEl.textContent = CONTACTS.department;
  if (scheduleEl) scheduleEl.textContent = CONTACTS.schedule;

  if (footerPhoneEl) {
    footerPhoneEl.textContent = CONTACTS.phone;
    footerPhoneEl.href = `tel:${CONTACTS.phone.replace(/[^+\d]/g, '')}`;
  }
  if (footerAddressEl) footerAddressEl.textContent = CONTACTS.address;
}

// Установка текущего года в подвале
function setCurrentYear() {
  const yearEl = document.getElementById('footer-year');
  if (yearEl) {
    yearEl.textContent = new Date().getFullYear();
  }
}

// Поиск из Hero блока
function setupSearch() {
  const input = document.getElementById('hero-search-input');
  const btn = document.getElementById('hero-search-btn');

  function doSearch() {
    const q = input?.value.trim();
    if (q) {
      window.location.href = `/venues.html?search=${encodeURIComponent(q)}`;
    } else {
      window.location.href = '/venues.html';
    }
  }

  btn?.addEventListener('click', doSearch);
  input?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') doSearch();
  });
}

// Загрузка площадок по 5 видам спорта
async function loadSportBlocks() {
  const container = document.getElementById('sport-blocks-container');
  if (!container) return;

  for (const block of SPORT_BLOCKS) {
    const sectionEl = document.createElement('div');
    sectionEl.className = 'py-8 border-b border-[#E5E7EB] last:border-b-0';
    sectionEl.innerHTML = `
      <div class="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div>
          <span class="sb-badge sb-badge-success mb-2">Вид спорта</span>
          <h3 class="text-xl font-semibold text-[#1A1A1A]">${block.title}</h3>
          <p class="text-sm text-[#6B7280] mt-1 max-w-2xl leading-relaxed">${block.description}</p>
        </div>
        <a href="/venues.html?sport_type_id=${block.id}" class="inline-flex items-center gap-1.5 text-sm font-medium text-[#16A34A] hover:text-[#15803D] whitespace-nowrap transition">
          <span>Все площадки вида «${block.title}»</span>
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75" d="M9 5l7 7-7 7" />
          </svg>
        </a>
      </div>

      <!-- Сетка 3 карточек -->
      <div id="sport-grid-${block.id}" class="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div class="col-span-3 text-center py-8 text-sm text-[#6B7280]">
          Загрузка объектов «${block.title}»...
        </div>
      </div>
    `;

    container.appendChild(sectionEl);

    // Подгружаем площадки с бэкенда
    loadVenuesForSport(block.id, block.fallbackPhoto);
  }
}

async function loadVenuesForSport(sportTypeId, fallbackPhoto) {
  const gridEl = document.getElementById(`sport-grid-${sportTypeId}`);
  if (!gridEl) return;

  try {
    const res = await api.get('/venues', {
      params: {
        sport_type_id: sportTypeId,
        limit: 3
      }
    });

    const venues = res.data || [];

    if (venues.length === 0) {
      gridEl.innerHTML = `
        <div class="col-span-3 p-8 border border-dashed border-[#E5E7EB] bg-[#F5F6F7] rounded-2xl text-center text-sm text-[#6B7280]">
          Скоро появятся новые площадки
        </div>
      `;
      return;
    }

    const cardsHtml = venues.map(v => {
      const bankLabel = v.bank === 'left' ? 'Левый берег' : 'Правый берег';
      const districtLabel = v.district ? `${escapeHtml(v.district)} р-н` : '';

      return `
        <div class="sb-card overflow-hidden flex flex-col justify-between hover:border-[#16A34A] transition">
          <div class="relative w-full aspect-[4/3] bg-[#F3F4F6] overflow-hidden">
            <img src="${v.main_photo_url || fallbackPhoto}" 
                 alt="Иллюстративное фото: ${escapeHtml(v.name)}" 
                 loading="lazy"
                 width="400"
                 height="300"
                 onerror="this.onerror=null; this.src='${fallbackPhoto}';"
                 class="w-full h-full object-cover">
            <div class="absolute top-3 left-3 flex gap-1.5 flex-wrap">
              <span class="px-2.5 py-1 rounded-full text-xs font-medium bg-white text-[#1A1A1A] border border-[#E5E7EB]">
                ${bankLabel}
              </span>
              ${districtLabel ? `
                <span class="px-2.5 py-1 rounded-full text-xs font-medium bg-white text-[#6B7280] border border-[#E5E7EB]">
                  ${districtLabel}
                </span>` : ''}
            </div>
          </div>

          <div class="p-5 flex-grow flex flex-col justify-between">
            <div>
              <h4 class="font-semibold text-[#1A1A1A] text-base leading-snug line-clamp-1" title="${escapeHtml(v.name)}">
                ${escapeHtml(v.name)}
              </h4>
              <p class="text-xs text-[#6B7280] mt-1.5 flex items-center gap-1.5 line-clamp-1" title="${escapeHtml(v.address)}">
                <svg class="w-3.5 h-3.5 flex-shrink-0 text-[#6B7280]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
                <span class="truncate">${escapeHtml(v.address)}</span>
              </p>
              <div class="mt-3 flex flex-wrap gap-1.5">
                <span class="sb-badge sb-badge-neutral">${escapeHtml(v.surface_type || 'Стандартное')}</span>
                <span class="sb-badge sb-badge-neutral">${escapeHtml(v.dimensions || 'Стандарт')}</span>
                ${v.has_lighting ? `<span class="sb-badge sb-badge-success">Освещение</span>` : ''}
                ${v.has_fence ? `<span class="sb-badge sb-badge-neutral">Ограждение</span>` : ''}
              </div>
            </div>

            <div class="pt-4 mt-4 border-t border-[#E5E7EB] flex items-center justify-end">
              <a href="/venue.html?id=${v.id}" class="sb-btn sb-btn-primary sb-btn-sm">
                Подробнее
              </a>
            </div>
          </div>
        </div>
      `;
    }).join('');

    // Если меньше 3 площадок, добавляем заглушку
    let placeholderHtml = '';
    if (venues.length < 3) {
      placeholderHtml = `
        <div class="p-8 border border-dashed border-[#E5E7EB] bg-[#F5F6F7] rounded-2xl flex flex-col items-center justify-center text-center text-xs text-[#6B7280]">
          <svg class="w-8 h-8 text-[#6B7280] mb-2 opacity-60" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75" d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
          </svg>
          <span class="font-medium text-[#1A1A1A]">Скоро появятся новые площадки</span>
          <span class="text-xs text-[#6B7280] mt-1">Идет подключение муниципальных объектов</span>
        </div>
      `;
    }

    gridEl.innerHTML = cardsHtml + placeholderHtml;

  } catch (err) {
    gridEl.innerHTML = `
      <div class="col-span-3 p-4 bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA] rounded-xl text-xs text-center">
        Не удалось загрузить объекты данного вида спорта.
      </div>
    `;
  }
}

// Настройка формы обратной связи
function setupFeedbackForm() {
  const form = document.getElementById('feedback-form');
  if (!form) return;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();

    const name = document.getElementById('fb-name').value.trim();
    const contact = document.getElementById('fb-contact').value.trim();
    const school = document.getElementById('fb-school').value.trim();
    const messageRaw = document.getElementById('fb-message').value.trim();

    if (!name || !contact || !messageRaw) {
      showError('Заполните обязательные поля', 'Пожалуйста, укажите ваше имя, контактные данные и суть вопроса.');
      return;
    }

    const fullMessage = school ? `[ОУ: ${school}] ${messageRaw}` : messageRaw;

    try {
      await api.post('/feedback', {
        name,
        email: contact,
        message: fullMessage,
      });

      Swal.fire({
        ...SWAL_BASE_CONFIG,
        icon: 'success',
        title: 'Обращение отправлено',
        html: `
          <p class="text-sm text-[#1A1A1A] mb-2">Уважаемый(ая) <b>${escapeHtml(name)}</b>,</p>
          <p class="text-sm text-[#6B7280]">ваше обращение сохранено и передано в отдел координации спортивных объектов. Ответ будет направлен на <b>${escapeHtml(contact)}</b>.</p>
        `,
        confirmButtonText: 'Понятно',
      });

      form.reset();
    } catch (err) {
      showError('Ошибка отправки', err.error || 'Не удалось отправить обращение');
    }
  });
}
