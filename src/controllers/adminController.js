/**
 * Контроллер административной панели.
 * Управление площадками, пользователями, всеми бронированиями, сервисными блокировками,
 * привязкой управляющих (venue_managers), обратной связью и журналом аудита.
 */
const db = require('../config/db');
const { AppError } = require('../middleware/errorHandler');

async function logAdminAction(req, action, entityType, entityId, details) {
  try {
    const ip = (req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '')
      .toString()
      .split(',')[0]
      .trim();
    await db.query(
      `INSERT INTO audit_logs (actor_user_id, actor_email, action, entity_type, entity_id, details, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [req.user?.id || null, req.user?.email || null, action, entityType, entityId || null, details || null, ip || null]
    );
  } catch (err) {
    console.error('[AuditLog Error]', err.message);
  }
}

async function assertVenueAccess(req, venueId) {
  if (req.user.role_name === 'admin') return;
  if (req.user.role_name === 'venue_manager') {
    const check = await db.query(
      'SELECT 1 FROM venue_managers WHERE user_id = $1 AND venue_id = $2',
      [req.user.id, venueId]
    );
    if (check.rowCount === 0) {
      throw new AppError('Доступ запрещён: данная площадка не закреплена за вами', 403);
    }
    return;
  }
  throw new AppError('Доступ запрещён', 403);
}

// 1. Управление площадками (CRUD)
async function getAdminVenues(req, res, next) {
  try {
    const params = [];
    let whereClause = '';
    if (req.user.role_name === 'venue_manager') {
      params.push(req.user.id);
      whereClause = 'WHERE v.id IN (SELECT venue_id FROM venue_managers WHERE user_id = $1)';
    }

    const result = await db.query(`
      SELECT v.*, d.name AS district, d.bank, st.name AS sport_type_name,
             (SELECT COUNT(*) FROM bookings b WHERE b.venue_id = v.id)::int AS total_bookings,
             (SELECT COUNT(*) FROM bookings b WHERE b.venue_id = v.id AND b.status = 'confirmed' AND b.end_at > NOW())::int AS active_bookings
      FROM venues v
      JOIN sport_types st ON v.sport_type_id = st.id
      LEFT JOIN districts d ON v.district_id = d.id
      ${whereClause}
      ORDER BY v.id ASC
    `, params);

    res.json({
      success: true,
      data: result.rows,
    });
  } catch (err) {
    next(err);
  }
}

async function createVenue(req, res, next) {
  try {
    const {
      name, address, district, district_id, latitude, longitude, sport_type_id,
      dimensions, surface_type, has_lighting, has_fence,
      description, is_active, photos, equipment
    } = req.body;

    if (!name || !address || latitude === undefined || longitude === undefined || !sport_type_id) {
      throw new AppError('Заполните обязательные поля: название, адрес, координаты и вид спорта', 400);
    }

    const client = await db.pool.connect();
    try {
      await client.query('BEGIN');

      let resolvedDistrictId = district_id ? parseInt(district_id, 10) : null;
      if (!resolvedDistrictId && district) {
        const dRes = await client.query('SELECT id FROM districts WHERE name = $1 OR id::text = $1', [district]);
        if (dRes.rowCount > 0) resolvedDistrictId = dRes.rows[0].id;
      }
      if (!resolvedDistrictId) {
        const dDef = await client.query('SELECT id FROM districts ORDER BY id ASC LIMIT 1');
        resolvedDistrictId = dDef.rows[0]?.id || 1;
      }

      const venueRes = await client.query(
        `INSERT INTO venues (name, address, district_id, latitude, longitude, sport_type_id, dimensions, surface_type, has_lighting, has_fence, description, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         RETURNING *`,
        [
          name, address, resolvedDistrictId, latitude, longitude, sport_type_id,
          dimensions || null, surface_type || null,
          !!has_lighting, !!has_fence, description || null,
          is_active !== undefined ? !!is_active : true
        ]
      );

      const venue = venueRes.rows[0];

      if (Array.isArray(photos) && photos.length > 0) {
        for (let i = 0; i < photos.length; i++) {
          const photoUrl = typeof photos[i] === 'string' ? photos[i].trim() : photos[i]?.photo_url?.trim();
          if (photoUrl) {
            await client.query(
              `INSERT INTO venue_photos (venue_id, photo_url, sort_order) VALUES ($1, $2, $3)`,
              [venue.id, photoUrl, i + 1]
            );
          }
        }
      }

      if (Array.isArray(equipment) && equipment.length > 0) {
        for (const item of equipment) {
          if (item && item.name) {
            await client.query(
              `INSERT INTO venue_equipment (venue_id, name, quantity, condition) VALUES ($1, $2, $3, $4)`,
              [venue.id, item.name, item.quantity || 1, item.condition || 'Хорошее']
            );
          }
        }
      }

      await client.query('COMMIT');

      const dInfo = await db.query('SELECT name AS district, bank FROM districts WHERE id = $1', [resolvedDistrictId]);
      venue.district = dInfo.rows[0]?.district || '';
      venue.bank = dInfo.rows[0]?.bank || '';

      await logAdminAction(req, 'create_venue', 'venue', venue.id, `Создана площадка «${venue.name}»`);

      res.status(201).json({
        success: true,
        message: 'Спортивная площадка успешно создана',
        data: venue,
      });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  } catch (err) {
    next(err);
  }
}

async function updateVenue(req, res, next) {
  try {
    const venueId = parseInt(req.params.id, 10);
    if (isNaN(venueId)) throw new AppError('Некорректный ID площадки', 400);

    await assertVenueAccess(req, venueId);

    const {
      name, address, district, district_id, latitude, longitude, sport_type_id,
      dimensions, surface_type, has_lighting, has_fence,
      description, is_active, photos, equipment
    } = req.body;

    const client = await db.pool.connect();
    try {
      await client.query('BEGIN');

      let resolvedDistrictId = district_id ? parseInt(district_id, 10) : null;
      if (!resolvedDistrictId && district) {
        const dRes = await client.query('SELECT id FROM districts WHERE name = $1 OR id::text = $1', [district]);
        if (dRes.rowCount > 0) resolvedDistrictId = dRes.rows[0].id;
      }

      const result = await client.query(
        `UPDATE venues
         SET name = COALESCE($1, name),
             address = COALESCE($2, address),
             district_id = COALESCE($3, district_id),
             latitude = COALESCE($4, latitude),
             longitude = COALESCE($5, longitude),
             sport_type_id = COALESCE($6, sport_type_id),
             dimensions = COALESCE($7, dimensions),
             surface_type = COALESCE($8, surface_type),
             has_lighting = COALESCE($9, has_lighting),
             has_fence = COALESCE($10, has_fence),
             description = COALESCE($11, description),
             is_active = COALESCE($12, is_active)
         WHERE id = $13
         RETURNING *`,
        [name, address, resolvedDistrictId, latitude, longitude, sport_type_id, dimensions, surface_type, has_lighting, has_fence, description, is_active, venueId]
      );

      if (result.rowCount === 0) {
        throw new AppError('Площадка не найдена', 404);
      }

      if (Array.isArray(photos)) {
        await client.query('DELETE FROM venue_photos WHERE venue_id = $1', [venueId]);
        for (let i = 0; i < photos.length; i++) {
          const p = photos[i];
          const photoUrl = typeof p === 'string' ? p.trim() : p?.photo_url?.trim();
          if (photoUrl) {
            await client.query(
              `INSERT INTO venue_photos (venue_id, photo_url, sort_order) VALUES ($1, $2, $3)`,
              [venueId, photoUrl, i + 1]
            );
          }
        }
      }

      if (Array.isArray(equipment)) {
        await client.query('DELETE FROM venue_equipment WHERE venue_id = $1', [venueId]);
        for (const item of equipment) {
          if (item && item.name && String(item.name).trim()) {
            await client.query(
              `INSERT INTO venue_equipment (venue_id, name, quantity, condition) VALUES ($1, $2, $3, $4)`,
              [venueId, String(item.name).trim(), parseInt(item.quantity, 10) || 1, item.condition || 'Хорошее']
            );
          }
        }
      }

      await client.query('COMMIT');

      const venue = result.rows[0];
      if (venue.district_id) {
        const dInfo = await db.query('SELECT name AS district, bank FROM districts WHERE id = $1', [venue.district_id]);
        venue.district = dInfo.rows[0]?.district || '';
        venue.bank = dInfo.rows[0]?.bank || '';
      }

      await logAdminAction(req, 'update_venue', 'venue', venue.id, `Обновлена площадка «${venue.name}» (is_active=${venue.is_active})`);

      res.json({
        success: true,
        message: 'Информация о площадке обновлена',
        data: venue,
      });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  } catch (err) {
    next(err);
  }
}

async function deleteVenue(req, res, next) {
  try {
    const venueId = parseInt(req.params.id, 10);
    if (isNaN(venueId)) throw new AppError('Некорректный ID площадки', 400);

    await assertVenueAccess(req, venueId);

    const result = await db.query(
      `UPDATE venues SET is_active = FALSE WHERE id = $1 RETURNING *`,
      [venueId]
    );

    if (result.rowCount === 0) {
      throw new AppError('Площадка не найдена', 404);
    }

    await logAdminAction(req, 'delete_venue', 'venue', venueId, `Деактивирована площадка «${result.rows[0].name}»`);

    res.json({
      success: true,
      message: 'Площадка деактивирована и скрыта из публичного каталога',
      data: result.rows[0],
    });
  } catch (err) {
    next(err);
  }
}

// 2. Управление пользователями и привязкой управляющих
async function getUsers(req, res, next) {
  try {
    const result = await db.query(`
      SELECT u.id, u.email, u.last_name, u.first_name, u.patronymic,
             CONCAT_WS(' ', u.last_name, u.first_name, u.patronymic) AS full_name,
             u.phone, u.role_id, r.name AS role_name,
             u.organization_id, o.name AS organization_name, u.created_at,
             (SELECT COUNT(*) FROM bookings b WHERE b.user_id = u.id)::int AS bookings_count,
             COALESCE(
               (SELECT array_agg(vm.venue_id ORDER BY vm.venue_id) FROM venue_managers vm WHERE vm.user_id = u.id),
               '{}'
             ) AS managed_venue_ids
      FROM users u
      JOIN roles r ON u.role_id = r.id
      LEFT JOIN organizations o ON u.organization_id = o.id
      ORDER BY u.id ASC
    `);

    res.json({
      success: true,
      data: result.rows,
    });
  } catch (err) {
    next(err);
  }
}

async function updateUser(req, res, next) {
  try {
    const userId = parseInt(req.params.id, 10);
    if (isNaN(userId)) throw new AppError('Некорректный ID пользователя', 400);

    const { last_name, first_name, patronymic, email, phone, role_id, organization_id } = req.body;

    const existing = await db.query('SELECT id, email FROM users WHERE id = $1', [userId]);
    if (existing.rowCount === 0) {
      throw new AppError('Пользователь не найден', 404);
    }

    if (email !== undefined) {
      const normalizedEmail = String(email).trim().toLowerCase();
      if (!normalizedEmail || !normalizedEmail.includes('@')) {
        throw new AppError('Укажите корректный email', 400);
      }
      const dup = await db.query('SELECT id FROM users WHERE LOWER(email) = $1 AND id <> $2', [normalizedEmail, userId]);
      if (dup.rowCount > 0) {
        throw new AppError('Пользователь с таким email уже существует', 409);
      }
    }

    if (role_id !== undefined) {
      const rCheck = await db.query('SELECT id FROM roles WHERE id = $1', [role_id]);
      if (rCheck.rowCount === 0) throw new AppError('Указанная роль не найдена', 400);
    }

    if (organization_id !== undefined && organization_id !== null && organization_id !== '') {
      const oCheck = await db.query('SELECT id FROM organizations WHERE id = $1', [organization_id]);
      if (oCheck.rowCount === 0) throw new AppError('Указанная организация не найдена', 400);
    }

    const updates = [];
    const values = [];

    if (last_name !== undefined) { values.push(String(last_name).trim()); updates.push(`last_name = $${values.length}`); }
    if (first_name !== undefined) { values.push(String(first_name).trim()); updates.push(`first_name = $${values.length}`); }
    if (patronymic !== undefined) { values.push(patronymic ? String(patronymic).trim() : null); updates.push(`patronymic = $${values.length}`); }
    if (email !== undefined) { values.push(String(email).trim().toLowerCase()); updates.push(`email = $${values.length}`); }
    if (phone !== undefined) { values.push(phone ? String(phone).trim() : null); updates.push(`phone = $${values.length}`); }
    if (role_id !== undefined) { values.push(parseInt(role_id, 10)); updates.push(`role_id = $${values.length}`); }
    if (organization_id !== undefined) {
      const parsedOrg = organization_id === null || organization_id === '' ? null : parseInt(organization_id, 10);
      values.push(parsedOrg);
      updates.push(`organization_id = $${values.length}`);
    }

    if (updates.length > 0) {
      values.push(userId);
      await db.query(`UPDATE users SET ${updates.join(', ')} WHERE id = $${values.length}`, values);
    }

    const updated = await db.query(`
      SELECT u.id, u.email, u.last_name, u.first_name, u.patronymic,
             CONCAT_WS(' ', u.last_name, u.first_name, u.patronymic) AS full_name,
             u.phone, u.role_id, r.name AS role_name,
             u.organization_id, o.name AS organization_name, u.created_at,
             (SELECT COUNT(*) FROM bookings b WHERE b.user_id = u.id)::int AS bookings_count,
             COALESCE(
               (SELECT array_agg(vm.venue_id ORDER BY vm.venue_id) FROM venue_managers vm WHERE vm.user_id = u.id),
               '{}'
             ) AS managed_venue_ids
      FROM users u
      JOIN roles r ON u.role_id = r.id
      LEFT JOIN organizations o ON u.organization_id = o.id
      WHERE u.id = $1
    `, [userId]);

    await logAdminAction(req, 'update_user', 'user', userId, `Обновлены данные пользователя ${updated.rows[0].email} (роль: ${updated.rows[0].role_name})`);

    res.json({
      success: true,
      message: 'Данные пользователя обновлены',
      data: updated.rows[0],
    });
  } catch (err) {
    next(err);
  }
}

async function updateUserVenues(req, res, next) {
  try {
    const userId = parseInt(req.params.id, 10);
    if (isNaN(userId)) throw new AppError('Некорректный ID пользователя', 400);

    const { venue_ids } = req.body;
    if (!Array.isArray(venue_ids)) {
      throw new AppError('Необходимо передать массив идентификаторов площадок (venue_ids)', 400);
    }

    const userRes = await db.query(
      `SELECT u.id, u.email, r.name AS role_name FROM users u JOIN roles r ON u.role_id = r.id WHERE u.id = $1`,
      [userId]
    );
    if (userRes.rowCount === 0) {
      throw new AppError('Пользователь не найден', 404);
    }

    const cleanIds = [...new Set(venue_ids.map(v => parseInt(v, 10)).filter(v => !isNaN(v) && v > 0))];

    const client = await db.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('DELETE FROM venue_managers WHERE user_id = $1', [userId]);
      for (const vid of cleanIds) {
        await client.query(
          'INSERT INTO venue_managers (user_id, venue_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
          [userId, vid]
        );
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    await logAdminAction(
      req,
      'assign_venue_manager',
      'user',
      userId,
      `Пользователю ${userRes.rows[0].email} назначены площадки: [${cleanIds.join(', ')}]`
    );

    res.json({
      success: true,
      message: 'Назначение площадок сохранено',
      data: { user_id: userId, managed_venue_ids: cleanIds },
    });
  } catch (err) {
    next(err);
  }
}

// 3. Управление всеми бронированиями
async function getAllBookings(req, res, next) {
  try {
    const { status, venue_id } = req.query;

    let queryText = `
      SELECT b.id, b.venue_id, v.name AS venue_name, v.address AS venue_address,
             st.name AS sport_type_name,
             b.user_id,
             CONCAT_WS(' ', u.last_name, u.first_name, u.patronymic) AS user_full_name,
             u.last_name AS user_last_name, u.first_name AS user_first_name, u.patronymic AS user_patronymic,
             u.email AS user_email, u.phone AS user_phone,
             b.organization_id, o.name AS organization_name,
             b.start_at, b.end_at, b.purpose, b.participants_count, b.status, b.created_at
      FROM bookings b
      JOIN venues v ON b.venue_id = v.id
      JOIN sport_types st ON v.sport_type_id = st.id
      JOIN users u ON b.user_id = u.id
      LEFT JOIN organizations o ON b.organization_id = o.id
      WHERE 1=1
    `;
    const params = [];

    if (req.user.role_name === 'venue_manager') {
      params.push(req.user.id);
      queryText += ` AND b.venue_id IN (SELECT venue_id FROM venue_managers WHERE user_id = $${params.length})`;
    }

    if (status) {
      params.push(status);
      queryText += ` AND b.status = $${params.length}`;
    }

    if (venue_id) {
      params.push(parseInt(venue_id, 10));
      queryText += ` AND b.venue_id = $${params.length}`;
    }

    queryText += ` ORDER BY b.start_at DESC`;

    const result = await db.query(queryText, params);

    res.json({
      success: true,
      count: result.rowCount,
      data: result.rows,
    });
  } catch (err) {
    next(err);
  }
}

async function updateBookingStatus(req, res, next) {
  try {
    const bookingId = parseInt(req.params.id, 10);
    const { status } = req.body;

    if (!['pending', 'confirmed', 'cancelled'].includes(status)) {
      throw new AppError('Некорректный статус бронирования (допустимо: pending, confirmed, cancelled)', 400);
    }

    const existing = await db.query('SELECT venue_id FROM bookings WHERE id = $1', [bookingId]);
    if (existing.rowCount === 0) {
      throw new AppError('Бронирование не найдено', 404);
    }

    await assertVenueAccess(req, existing.rows[0].venue_id);

    const result = await db.query(
      `UPDATE bookings SET status = $1 WHERE id = $2 RETURNING *`,
      [status, bookingId]
    );

    await logAdminAction(req, 'update_booking_status', 'booking', bookingId, `Статус бронирования #${bookingId} изменён на "${status}"`);

    res.json({
      success: true,
      message: `Статус бронирования успешно изменен на "${status}"`,
      data: result.rows[0],
    });
  } catch (err) {
    next(err);
  }
}

// 4. Управление блокировками площадок (ремонт / мероприятия)
async function getAllBlocks(req, res, next) {
  try {
    const params = [];
    let whereClause = '';
    if (req.user.role_name === 'venue_manager') {
      params.push(req.user.id);
      whereClause = 'WHERE vb.venue_id IN (SELECT venue_id FROM venue_managers WHERE user_id = $1)';
    }

    const result = await db.query(`
      SELECT vb.*, v.name AS venue_name, v.address AS venue_address
      FROM venue_blocks vb
      JOIN venues v ON vb.venue_id = v.id
      ${whereClause}
      ORDER BY vb.start_at DESC
    `, params);

    res.json({
      success: true,
      data: result.rows,
    });
  } catch (err) {
    next(err);
  }
}

async function createBlock(req, res, next) {
  try {
    const { venue_id, start_at, end_at, reason, note } = req.body;

    if (!venue_id || !start_at || !end_at || !reason) {
      throw new AppError('Заполните обязательные поля: площадка, время начала и окончания, причина блокировки', 400);
    }

    await assertVenueAccess(req, parseInt(venue_id, 10));

    const startDate = new Date(start_at);
    const endDate = new Date(end_at);

    if (endDate <= startDate) {
      throw new AppError('Время окончания блокировки должно быть строго позже времени начала', 400);
    }

    const result = await db.query(
      `INSERT INTO venue_blocks (venue_id, start_at, end_at, reason, note)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [venue_id, startDate.toISOString(), endDate.toISOString(), reason, note || null]
    );

    await logAdminAction(req, 'create_block', 'venue_block', result.rows[0].id, `Блокировка площадки #${venue_id}: ${reason}`);

    res.status(201).json({
      success: true,
      message: 'Площадка успешно заблокирована на указанный период',
      data: result.rows[0],
    });
  } catch (err) {
    next(err);
  }
}

async function updateBlock(req, res, next) {
  try {
    const blockId = parseInt(req.params.id, 10);
    if (isNaN(blockId)) throw new AppError('Некорректный ID блокировки', 400);

    const existing = await db.query('SELECT * FROM venue_blocks WHERE id = $1', [blockId]);
    if (existing.rowCount === 0) {
      throw new AppError('Блокировка не найдена', 404);
    }

    const current = existing.rows[0];
    await assertVenueAccess(req, current.venue_id);

    const { start_at, end_at, reason, note } = req.body;
    const startDate = start_at ? new Date(start_at) : new Date(current.start_at);
    const endDate = end_at ? new Date(end_at) : new Date(current.end_at);

    if (isNaN(startDate.getTime()) || isNaN(endDate.getTime()) || endDate <= startDate) {
      throw new AppError('Время окончания блокировки должно быть строго позже времени начала', 400);
    }

    const result = await db.query(
      `UPDATE venue_blocks
       SET start_at = $1,
           end_at = $2,
           reason = COALESCE($3, reason),
           note = COALESCE($4, note)
       WHERE id = $5
       RETURNING *`,
      [startDate.toISOString(), endDate.toISOString(), reason, note, blockId]
    );

    await logAdminAction(req, 'update_block', 'venue_block', blockId, `Обновлена блокировка #${blockId} (площадка #${current.venue_id})`);

    res.json({
      success: true,
      message: 'Блокировка обновлена',
      data: result.rows[0],
    });
  } catch (err) {
    next(err);
  }
}

async function deleteBlock(req, res, next) {
  try {
    const blockId = parseInt(req.params.id, 10);
    if (isNaN(blockId)) throw new AppError('Некорректный ID блокировки', 400);

    const existing = await db.query('SELECT venue_id FROM venue_blocks WHERE id = $1', [blockId]);
    if (existing.rowCount === 0) {
      throw new AppError('Блокировка не найдена', 404);
    }

    await assertVenueAccess(req, existing.rows[0].venue_id);

    const result = await db.query(`DELETE FROM venue_blocks WHERE id = $1 RETURNING *`, [blockId]);

    await logAdminAction(req, 'delete_block', 'venue_block', blockId, `Снята блокировка #${blockId} (площадка #${result.rows[0].venue_id})`);

    res.json({
      success: true,
      message: 'Блокировка снята. Площадка снова доступна для бронирования',
      data: result.rows[0],
    });
  } catch (err) {
    next(err);
  }
}

// 5. Журнал действий (логи для главного администратора)
async function getAuditLogs(req, res, next) {
  try {
    const { action, limit } = req.query;
    const parsedLimit = Math.min(Math.max(parseInt(limit, 10) || 200, 1), 500);

    const params = [];
    let queryText = `
      SELECT l.id, l.actor_user_id, l.actor_email,
             CONCAT_WS(' ', u.last_name, u.first_name, u.patronymic) AS actor_full_name,
             l.action, l.entity_type, l.entity_id, l.details, l.ip_address, l.created_at
      FROM audit_logs l
      LEFT JOIN users u ON l.actor_user_id = u.id
      WHERE 1=1
    `;

    if (action) {
      params.push(action);
      queryText += ` AND l.action = $${params.length}`;
    }

    params.push(parsedLimit);
    queryText += ` ORDER BY l.created_at DESC, l.id DESC LIMIT $${params.length}`;

    const result = await db.query(queryText, params);

    res.json({
      success: true,
      count: result.rowCount,
      data: result.rows,
    });
  } catch (err) {
    next(err);
  }
}

// 6. Обращения пользователей (обратная связь)
async function getFeedback(req, res, next) {
  try {
    const result = await db.query(
      `SELECT id, name, email, message, created_at FROM feedback ORDER BY created_at DESC, id DESC LIMIT 200`
    );
    res.json({
      success: true,
      count: result.rowCount,
      data: result.rows,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getAdminVenues,
  createVenue,
  updateVenue,
  deleteVenue,
  getUsers,
  updateUser,
  updateUserVenues,
  getAllBookings,
  updateBookingStatus,
  getAllBlocks,
  createBlock,
  updateBlock,
  deleteBlock,
  getAuditLogs,
  getFeedback,
};
