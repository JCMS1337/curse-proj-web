/**
 * Контроллер каталога спортивных площадок и проверки доступности слотов.
 */
const { z } = require('zod');
const db = require('../config/db');
const { AppError } = require('../middleware/errorHandler');

// Получение списка спортивных площадок с фильтрацией и поиском
async function getVenues(req, res, next) {
  try {
    const { 
      sport_type, 
      sport_type_id, 
      bank, 
      district, 
      has_lighting, 
      has_fence, 
      search, 
      is_active,
      limit,
      offset 
    } = req.query;

    let queryText = `
      SELECT v.id, v.name, v.address, d.bank, d.name AS district, v.latitude, v.longitude, 
             v.sport_type_id, st.name AS sport_type, st.name AS sport_type_name,
             v.dimensions, v.surface_type, v.has_lighting, v.has_fence, 
             v.description, v.is_active, v.created_at,
             (
               SELECT photo_url 
               FROM venue_photos 
               WHERE venue_id = v.id 
               ORDER BY sort_order ASC, id ASC 
               LIMIT 1
             ) AS main_photo_url,
             (
               SELECT json_agg(json_build_object(
                 'id', vp.id, 
                 'photo_url', vp.photo_url, 
                 'url', vp.photo_url,
                 'sort_order', vp.sort_order,
                 'is_real', vp.is_real,
                 'author', vp.author,
                 'license', l.name,
                 'license_url', l.url,
                 'source_url', vp.source_url,
                 'title', vp.title
               ) ORDER BY vp.sort_order ASC, vp.id ASC)
               FROM venue_photos vp
               LEFT JOIN licenses l ON vp.license_id = l.id
               WHERE vp.venue_id = v.id
             ) AS photos,
             (
               SELECT COUNT(*) FROM bookings b WHERE b.venue_id = v.id AND b.status != 'cancelled'
             )::int AS bookings_count
      FROM venues v
      JOIN sport_types st ON v.sport_type_id = st.id
      JOIN districts d ON v.district_id = d.id
      WHERE 1=1
    `;

    const queryParams = [];

    // Фильтр активности площадки (по умолчанию только активные)
    if (is_active !== undefined && is_active !== 'all') {
      queryParams.push(is_active === 'true' || is_active === true);
      queryText += ` AND v.is_active = $${queryParams.length}`;
    } else if (is_active !== 'all') {
      queryText += ` AND v.is_active = TRUE`;
    }

    // Фильтр по виду спорта (по ID или названию)
    if (sport_type_id) {
      queryParams.push(parseInt(sport_type_id, 10));
      queryText += ` AND v.sport_type_id = $${queryParams.length}`;
    } else if (sport_type) {
      if (!isNaN(parseInt(sport_type, 10))) {
        queryParams.push(parseInt(sport_type, 10));
        queryText += ` AND v.sport_type_id = $${queryParams.length}`;
      } else {
        queryParams.push(sport_type.trim());
        queryText += ` AND st.name ILIKE $${queryParams.length}`;
      }
    }

    // Фильтр по берегу (left / right)
    if (bank && bank.trim() !== '') {
      queryParams.push(bank.trim().toLowerCase());
      queryText += ` AND LOWER(d.bank) = $${queryParams.length}`;
    }

    // Фильтр по району
    if (district && district.trim() !== '') {
      queryParams.push(`%${district.trim()}%`);
      queryText += ` AND d.name ILIKE $${queryParams.length}`;
    }

    // Фильтр по наличию освещения
    if (has_lighting !== undefined && has_lighting !== '') {
      queryParams.push(has_lighting === 'true' || has_lighting === true);
      queryText += ` AND v.has_lighting = $${queryParams.length}`;
    }

    // Фильтр по наличию ограждения
    if (has_fence !== undefined && has_fence !== '') {
      queryParams.push(has_fence === 'true' || has_fence === true);
      queryText += ` AND v.has_fence = $${queryParams.length}`;
    }

    // Поисковая строка по названию или адресу (регистронезависимо)
    if (search && search.trim() !== '') {
      queryParams.push(`%${search.trim()}%`);
      queryText += ` AND (v.name ILIKE $${queryParams.length} OR v.address ILIKE $${queryParams.length} OR d.name ILIKE $${queryParams.length} OR v.description ILIKE $${queryParams.length})`;
    }

    queryText += ` ORDER BY v.id ASC`;

    // Пагинация (limit / offset)
    if (limit && !isNaN(parseInt(limit, 10))) {
      queryParams.push(parseInt(limit, 10));
      queryText += ` LIMIT $${queryParams.length}`;
    }

    if (offset && !isNaN(parseInt(offset, 10))) {
      queryParams.push(parseInt(offset, 10));
      queryText += ` OFFSET $${queryParams.length}`;
    }

    const result = await db.query(queryText, queryParams);

    res.json({
      success: true,
      count: result.rowCount,
      data: result.rows,
    });
  } catch (err) {
    next(err);
  }
}

// Получение детальной информации о конкретной площадке (включая фото и инвентарь)
async function getVenueById(req, res, next) {
  try {
    const venueId = parseInt(req.params.id, 10);
    if (isNaN(venueId)) {
      throw new AppError('Некорректный идентификатор площадки', 400);
    }

    const venueRes = await db.query(
      `SELECT v.id, v.name, v.address, d.bank, d.name AS district, v.latitude, v.longitude, 
              v.sport_type_id, st.name AS sport_type, st.name AS sport_type_name, st.description AS sport_type_description,
              v.dimensions, v.surface_type, v.has_lighting, v.has_fence, 
              v.description, v.is_active, v.created_at
       FROM venues v
       JOIN sport_types st ON v.sport_type_id = st.id
       JOIN districts d ON v.district_id = d.id
       WHERE v.id = $1`,
      [venueId]
    );

    if (venueRes.rowCount === 0) {
      throw new AppError('Спортивная площадка не найдена', 404);
    }

    const venue = venueRes.rows[0];

    // Фотографии площадки со справочником лицензий (3НФ)
    const photosRes = await db.query(
      `SELECT vp.id, vp.photo_url, vp.photo_url AS url, vp.sort_order, vp.is_real,
              vp.author, l.name AS license, l.url AS license_url, vp.source_url, vp.title 
       FROM venue_photos vp
       LEFT JOIN licenses l ON vp.license_id = l.id
       WHERE vp.venue_id = $1 
       ORDER BY vp.sort_order ASC, vp.id ASC`,
      [venueId]
    );

    // Оборудование площадки
    const equipmentRes = await db.query(
      `SELECT id, name, quantity, condition 
       FROM venue_equipment 
       WHERE venue_id = $1 
       ORDER BY id ASC`,
      [venueId]
    );

    venue.photos = photosRes.rows;
    venue.equipment = equipmentRes.rows;

    res.json({
      success: true,
      data: venue,
    });
  } catch (err) {
    next(err);
  }
}

// Проверка занятости и доступности интервалов площадки
async function getVenueAvailability(req, res, next) {
  try {
    const venueId = parseInt(req.params.id, 10);
    if (isNaN(venueId)) {
      throw new AppError('Некорректный идентификатор площадки', 400);
    }

    // Диапазон дат: по умолчанию сегодня и следующие 14 дней
    let fromDate = req.query.from ? new Date(req.query.from) : new Date();
    let toDate = req.query.to ? new Date(req.query.to) : new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);

    if (isNaN(fromDate.getTime()) || isNaN(toDate.getTime())) {
      throw new AppError('Некорректный формат дат (используйте формат ISO или YYYY-MM-DD)', 400);
    }

    if (toDate <= fromDate) {
      throw new AppError('Дата окончания периода должна быть позже даты начала', 400);
    }

    // 1. Получаем активные бронирования (без персональных данных и цели занятия, п. 4.1.2 ТЗ)
    const bookingsRes = await db.query(
      `SELECT b.id, b.start_at, b.end_at, b.status
       FROM bookings b
       WHERE b.venue_id = $1 
          AND b.status != 'cancelled'
          AND tstzrange(b.start_at, b.end_at) && tstzrange($2::timestamptz, $3::timestamptz)
       ORDER BY b.start_at ASC`,
      [venueId, fromDate.toISOString(), toDate.toISOString()]
    );

    // 2. Получаем блокировки площадки (ремонт, техобслуживание, без примечания note)
    const blocksRes = await db.query(
      `SELECT vb.id, vb.start_at, vb.end_at, vb.reason
       FROM venue_blocks vb
       WHERE vb.venue_id = $1 
          AND tstzrange(vb.start_at, vb.end_at) && tstzrange($2::timestamptz, $3::timestamptz)
       ORDER BY vb.start_at ASC`,
      [venueId, fromDate.toISOString(), toDate.toISOString()]
    );

    res.json({
      success: true,
      data: {
        venue_id: venueId,
        from: fromDate.toISOString(),
        to: toDate.toISOString(),
        bookings: bookingsRes.rows,
        blocks: blocksRes.rows,
      },
    });
  } catch (err) {
    next(err);
  }
}

// Получение списка всех видов спорта
async function getSportTypes(req, res, next) {
  try {
    const result = await db.query('SELECT id, name, description FROM sport_types ORDER BY id ASC');
    res.json({
      success: true,
      data: result.rows,
    });
  } catch (err) {
    next(err);
  }
}

// Получение списка районов и берегов Новосибирска из БД (3НФ)
async function getDistricts(req, res, next) {
  try {
    const result = await db.query('SELECT name, bank FROM districts ORDER BY name ASC');
    res.json({
      success: true,
      data: result.rows,
    });
  } catch (err) {
    next(err);
  }
}

// Получение списка всех использованных реальных фотографий для страницы credits.html
async function getPhotoCredits(req, res, next) {
  try {
    const result = await db.query(`
      SELECT DISTINCT ON (vp.photo_url)
             vp.id, vp.photo_url, vp.photo_url AS url, vp.is_real, vp.author,
             l.name AS license, l.url AS license_url, vp.source_url, vp.title
      FROM venue_photos vp
      LEFT JOIN licenses l ON vp.license_id = l.id
      WHERE vp.is_real = true AND vp.source_url IS NOT NULL
      ORDER BY vp.photo_url ASC, vp.id ASC
    `);

    res.json({
      success: true,
      count: result.rowCount,
      data: result.rows,
    });
  } catch (err) {
    next(err);
  }
}

// Отправка обращения через форму обратной связи
async function submitFeedback(req, res, next) {
  try {
    const { name, email, message } = req.body;
    const result = await db.query(
      `INSERT INTO feedback (name, email, message)
       VALUES ($1, $2, $3)
       RETURNING id, name, email, message, created_at`,
      [name, email, message]
    );

    res.status(201).json({
      success: true,
      message: 'Обращение успешно сохранено и передано в отдел координации',
      data: result.rows[0],
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getVenues,
  getVenueById,
  getVenueAvailability,
  getSportTypes,
  getDistricts,
  getPhotoCredits,
  submitFeedback,
};
