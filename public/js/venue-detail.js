/**
 * Модуль карточки площадки, календаря доступности и формы бронирования.
 */

let venueId = null;
let currentVenue = null;
let currentPhotosList = [];
let currentAvailability = null;
let myBookingsForVenue = [];
let selectedDateStr = null;

document.addEventListener('DOMContentLoaded', async () => {
  const params = new URLSearchParams(window.location.search);
  venueId = parseInt(params.get('id'), 10);

  if (!venueId || isNaN(venueId)) {
    showError('Ошибка', 'Не указан идентификатор площадки').then(() => {
      window.location.href = '/venues.html';
    });
    return;
  }

  // Настройка даты по умолчанию (сегодня в формате YYYY-MM-DD)
  const today = new Date();
  const yyyy = today.getFullYear();
  const mm = String(today.getMonth() + 1).padStart(2, '0');
  const dd = String(today.getDate()).padStart(2, '0');
  selectedDateStr = `${yyyy}-${mm}-${dd}`;

  const datePicker = document.getElementById('schedule-date-picker');
  datePicker.value = selectedDateStr;
  datePicker.min = selectedDateStr;

  datePicker.addEventListener('change', (e) => {
    selectedDateStr = e.target.value;
    loadAvailability();
  });

  // Автозаполнение организации текущего пользователя
  const user = getUser();
  const orgInput = document.getElementById('book-organization');
  if (user && orgInput) {
    orgInput.value = user.organization_name || 'Индивидуальный тренер / без ОУ';
  } else if (orgInput) {
    orgInput.value = 'Требуется авторизация в системе';
  }

  // Обработка отправки формы бронирования
  document.getElementById('booking-form')?.addEventListener('submit', handleBookingSubmit);

  await loadVenueDetails();
  await loadAvailability();
});

// Загрузка детальной информации о площадке
async function loadVenueDetails() {
  try {
    const res = await api.get(`/venues/${venueId}`);
    currentVenue = res.data;

    document.getElementById('venue-loading').classList.add('hidden');
    document.getElementById('venue-content').classList.remove('hidden');

    // Хлебные крошки и заголовки
    document.getElementById('breadcrumb-venue-name').textContent = currentVenue.name;
    document.getElementById('venue-title').textContent = currentVenue.name;
    document.getElementById('venue-address').innerHTML = `
      <svg class="w-4 h-4 text-[#16a34a] flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
      </svg>
      ${escapeHtml(currentVenue.address)}
    `;
    document.getElementById('venue-sport-badge').textContent = currentVenue.sport_type_name;

    // Параметры
    document.getElementById('venue-dimensions').textContent = currentVenue.dimensions || 'Не указаны';
    document.getElementById('venue-surface').textContent = currentVenue.surface_type || 'Стандартное';
    document.getElementById('venue-lighting').textContent = currentVenue.has_lighting ? 'Есть (мачтовое/LED)' : 'Отсутствует';
    document.getElementById('venue-fence').textContent = currentVenue.has_fence ? 'Есть по периметру' : 'Открытая зона';
    document.getElementById('venue-description').textContent = currentVenue.description || 'Описание отсутствует.';

    // Галерея фото
    const defaultPhoto = `/img/venues/${getSportFolder(currentVenue.sport_type_id)}/1.svg`;
    const photos = currentVenue.photos && currentVenue.photos.length > 0
      ? currentVenue.photos
      : [{ photo_url: defaultPhoto, is_real: false }];

    currentPhotosList = photos;

    const mainPhoto = document.getElementById('main-photo');
    mainPhoto.src = photos[0].photo_url;
    updatePhotoCredit(photos[0]);

    mainPhoto.onerror = function() {
      this.onerror = null;
      this.src = defaultPhoto;
      updatePhotoCredit(null);
    };

    const thumbContainer = document.getElementById('thumbnails-container');
    thumbContainer.innerHTML = photos.map((p, idx) => `
      <button type="button" class="w-24 aspect-[4/3] rounded-xl overflow-hidden border-2 flex-shrink-0 transition ${idx === 0 ? 'border-[#16A34A]' : 'border-transparent hover:border-[#E5E7EB]'}"
              onclick="selectPhotoByIndex(${idx}, this)">
        <img src="${p.photo_url}" alt="Миниатюра" loading="lazy" width="96" height="72" onerror="this.onerror=null; this.src='${defaultPhoto}';" class="w-full h-full object-cover">
      </button>
    `).join('');

    // Оборудование строками
    const eqGrid = document.getElementById('equipment-grid');
    if (currentVenue.equipment && currentVenue.equipment.length > 0) {
      eqGrid.innerHTML = currentVenue.equipment.map(eq => `
        <div class="py-3 border-b border-[#E5E7EB] last:border-b-0 flex items-center justify-between gap-4 text-sm">
          <span class="font-medium text-[#1A1A1A]">${escapeHtml(eq.name)}</span>
          <div class="flex items-center gap-3 flex-shrink-0">
            <span class="text-xs text-[#6B7280]">Кол-во: <b class="text-[#1A1A1A]">${eq.quantity}</b></span>
            <span class="sb-badge sb-badge-success">${escapeHtml(eq.condition)}</span>
          </div>
        </div>
      `).join('');
    } else {
      eqGrid.innerHTML = `<div class="py-4 text-sm text-[#6B7280]">Сведения об инвентаре отсутствуют.</div>`;
    }

  } catch (err) {
    document.getElementById('venue-loading').innerHTML = `
      <div class="text-red-500 text-sm">Не удалось загрузить данные площадки: ${escapeHtml(err.error || err.message)}</div>
    `;
  }
}

function updatePhotoCredit(photo) {
  const creditEl = document.getElementById('photo-credit');
  const creditText = document.getElementById('photo-credit-text');
  const creditSource = document.getElementById('photo-credit-source');
  if (!creditEl || !creditText) return;

  if (photo && photo.is_real && photo.author) {
    const licUrl = photo.license_url || 'https://creativecommons.org/licenses/';
    const licName = photo.license || 'Свободная лицензия';
    creditText.innerHTML = `Иллюстративное фото. Автор: <b>${escapeHtml(photo.author)}</b>, <a href="${licUrl}" target="_blank" rel="noopener noreferrer" class="text-[#16a34a] hover:underline font-semibold">${escapeHtml(licName)}</a>`;
    if (photo.source_url) {
      creditSource.href = photo.source_url;
      creditSource.classList.remove('hidden');
    } else {
      creditSource.classList.add('hidden');
    }
    creditEl.classList.remove('hidden');
  } else {
    creditEl.classList.add('hidden');
  }
}

function selectPhotoByIndex(idx, btn) {
  const p = currentPhotosList[idx];
  if (!p) return;
  const mainPhoto = document.getElementById('main-photo');
  mainPhoto.src = p.photo_url;
  updatePhotoCredit(p);

  document.querySelectorAll('#thumbnails-container button').forEach(b => {
    b.classList.remove('border-[#16A34A]');
    b.classList.add('border-transparent');
  });
  btn.classList.remove('border-transparent');
  btn.classList.add('border-[#16A34A]');
}

// Загрузка доступности на выбранную дату
async function loadAvailability() {
  const slotsGrid = document.getElementById('slots-grid');
  slotsGrid.innerHTML = `<div class="col-span-7 text-center py-6 text-slate-400 text-xs">Загрузка слотов...</div>`;

  try {
    const from = `${selectedDateStr}T00:00:00Z`;
    const to = `${selectedDateStr}T23:59:59Z`;

    const res = await api.get(`/venues/${venueId}/availability`, { params: { from, to } });
    currentAvailability = res.data;

    if (isAuthenticated()) {
      try {
        const myRes = await api.get('/bookings/my');
        myBookingsForVenue = (myRes.data || []).filter(b => Number(b.venue_id) === Number(venueId) && b.status !== 'cancelled');
      } catch (e) {
        myBookingsForVenue = [];
      }
    } else {
      myBookingsForVenue = [];
    }

    renderSlotsGrid();
  } catch (err) {
    slotsGrid.innerHTML = `<div class="col-span-7 text-center py-6 text-red-500 text-xs">Ошибка загрузки расписания</div>`;
  }
}

// Построение почасовой сетки (с 08:00 до 22:00)
function renderSlotsGrid() {
  const container = document.getElementById('slots-grid');
  container.innerHTML = '';

  const bookings = currentAvailability?.bookings || [];
  const blocks = currentAvailability?.blocks || [];

  // Часы работы муниципальных площадок: 08:00 - 22:00
  for (let hour = 8; hour < 22; hour++) {
    const startHourStr = String(hour).padStart(2, '0') + ':00';
    const endHourStr = String(hour + 1).padStart(2, '0') + ':00';

    const slotStart = new Date(`${selectedDateStr}T${startHourStr}:00`);
    const slotEnd = new Date(`${selectedDateStr}T${endHourStr}:00`);

    // Проверяем пересечение с бронями
    const conflictBooking = bookings.find(b => {
      const bStart = new Date(b.start_at);
      const bEnd = new Date(b.end_at);
      return bStart < slotEnd && bEnd > slotStart;
    });

    // Проверяем пересечение с блокировками
    const conflictBlock = blocks.find(blk => {
      const blkStart = new Date(blk.start_at);
      const blkEnd = new Date(blk.end_at);
      return blkStart < slotEnd && blkEnd > slotStart;
    });

    let status = 'available';
    let label = 'Свободно';
    let info = '';

    if (conflictBlock) {
      status = 'blocked';
      label = 'Ремонт';
      info = conflictBlock.reason || 'Техническое обслуживание';
    } else if (conflictBooking) {
      status = 'booked';
      const ownBooking = myBookingsForVenue.find(mb => Number(mb.id) === Number(conflictBooking.id));
      if (ownBooking) {
        label = 'Ваша бронь';
        info = ownBooking.purpose || 'Ваше бронирование';
      } else {
        label = 'Занято';
        info = 'Время занято';
      }
    }

    const slotEl = document.createElement('div');
    slotEl.className = `time-slot p-3 rounded-xl border text-center transition flex flex-col justify-between min-h-[72px] ${
      status === 'available'
        ? 'available bg-white border-[#E5E7EB] text-[#1A1A1A] cursor-pointer'
        : status === 'blocked'
        ? 'bg-[#FEF3C7] border-[#FDE68A] text-[#B45309] cursor-not-allowed'
        : 'bg-[#F3F4F6] border-[#E5E7EB] text-[#6B7280] cursor-not-allowed'
    }`;

    slotEl.title = info || `${startHourStr} - ${endHourStr}: Свободно для бронирования`;

    slotEl.innerHTML = `
      <span class="text-xs font-semibold">${startHourStr} – ${endHourStr}</span>
      <span class="text-[11px] font-medium mt-1">
        ${label}
      </span>
    `;

    if (status === 'available') {
      slotEl.onclick = () => selectSlot(startHourStr, endHourStr, slotEl);
    }

    container.appendChild(slotEl);
  }
}

// Выбор временного интервала кликом по слоту
function selectSlot(startHour, endHour, el) {
  document.querySelectorAll('.time-slot').forEach(s => s.classList.remove('selected'));
  el.classList.add('selected');

  document.getElementById('book-start-time').value = startHour;
  document.getElementById('book-end-time').value = endHour;

  // Плавный скролл к форме
  document.getElementById('booking-form').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// Отправка заявки на бронирование
async function handleBookingSubmit(e) {
  e.preventDefault();

  if (!isAuthenticated()) {
    Swal.fire({
      ...SWAL_BASE_CONFIG,
      icon: 'info',
      title: 'Требуется авторизация',
      text: 'Для бронирования муниципальной площадки необходимо войти в систему под учетной записью учителя или тренера.',
      showCancelButton: true,
      confirmButtonText: 'Войти в систему',
      cancelButtonText: 'Отмена',
    }).then((res) => {
      if (res.isConfirmed) {
        window.location.href = `/login.html?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`;
      }
    });
    return;
  }

  const startTime = document.getElementById('book-start-time').value;
  const endTime = document.getElementById('book-end-time').value;
  const purpose = document.getElementById('book-purpose').value.trim();
  const participantsCount = parseInt(document.getElementById('book-participants').value, 10);

  if (!startTime || !endTime || !purpose || isNaN(participantsCount)) {
    showError('Заполните все поля', 'Пожалуйста, укажите время начала, окончания, цель и количество участников.');
    return;
  }

  if (participantsCount < 1 || participantsCount > 200) {
    showError('Некорректное количество участников', 'Укажите целое число участников от 1 до 200.');
    return;
  }

  const startAt = new Date(`${selectedDateStr}T${startTime}:00`).toISOString();
  const endAt = new Date(`${selectedDateStr}T${endTime}:00`).toISOString();

  if (new Date(endAt) <= new Date(startAt)) {
    showError('Некорректное время', 'Время окончания должно быть строго позже времени начала.');
    return;
  }

  const submitBtn = document.getElementById('submit-booking-btn');
  const originalBtnText = submitBtn.innerHTML;
  submitBtn.disabled = true;
  submitBtn.innerHTML = `
    <span class="inline-block animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent mr-2"></span>
    Отправка заявки...
  `;

  try {
    const res = await api.post('/bookings', {
      venue_id: venueId,
      start_at: startAt,
      end_at: endAt,
      purpose,
      participants_count: participantsCount,
    });

    await Swal.fire({
      ...SWAL_BASE_CONFIG,
      icon: 'success',
      title: 'Площадка забронирована',
      html: `
        <p class="text-sm text-[#1A1A1A] mb-2">Заявка зарегистрирована в системе.</p>
        <p class="text-xs text-[#6B7280]">Дата: <b>${selectedDateStr}</b>, время: <b>${startTime} – ${endTime}</b></p>
      `,
      confirmButtonText: 'Перейти в личный кабинет',
      showCancelButton: true,
      cancelButtonText: 'Остаться здесь',
    }).then((action) => {
      if (action.isConfirmed) {
        window.location.href = '/cabinet.html';
      } else {
        loadAvailability();
      }
    });

  } catch (err) {
    showError('Не удалось забронировать', err.error || 'Произошла ошибка при сохранении бронирования.');
  } finally {
    submitBtn.disabled = false;
    submitBtn.innerHTML = originalBtnText;
  }
}

// Определение папки по ID вида спорта
function getSportFolder(sportTypeId) {
  const id = parseInt(sportTypeId, 10);
  switch (id) {
    case 1: return 'football';
    case 2: return 'basketball';
    case 3: return 'volleyball';
    case 4: return 'universal';
    case 5: return 'athletics';
    default: return 'football';
  }
}
