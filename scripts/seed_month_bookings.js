/**
 * Скрипт генерации реалистичного расписания бронирований на 30 дней вперёд.
 * Запуск: node scripts/seed_month_bookings.js
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const { Client } = require('pg');

const PURPOSES_BY_SPORT = {
  1: [
    'Урок физкультуры 9А класс (футбол)',
    'Тренировка школьной футбольной команды',
    'Товарищеский матч между 10-ми классами',
    'Подготовка к районному турниру «Кожаный мяч»',
    'Секция мини-футбола (7–8 классы)',
  ],
  2: [
    'Тренировка школьной баскетбольной секции',
    'Урок физкультуры 10Б класс (баскетбол)',
    'Подготовка к школьной баскетбольной лиге',
    'Спарринг сборной школы по стритболу',
    'Занятие секции баскетбола (8–9 классы)',
  ],
  3: [
    'Занятие волейбольной секции (девушки)',
    'Урок физкультуры 11А класс (волейбол)',
    'Подготовка к районной спартакиаде по волейболу',
    'Тренировка смешанной сборной школы',
    'Турнир параллели 9-х классов по волейболу',
  ],
  4: [
    'Урок физкультуры (ОФП и подвижные игры)',
    'Подготовка к районной спартакиаде',
    'Спортивный час группы продлённого дня',
    'Школьный день здоровья (6–7 классы)',
    'Тренировка школьного спортивного клуба',
  ],
  5: [
    'Занятие по лёгкой атлетике (спринт и эстафета)',
    'Сдача нормативов ГТО (бег и прыжки)',
    'Тренировка сборной школы по лёгкой атлетике',
    'Урок физкультуры 8А класс (кроссовая подготовка)',
    'Подготовка к городской легкоатлетической эстафете',
  ],
};

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

async function seedMonthBookings() {
  const clientConfig = process.env.DATABASE_URL
    ? {
        connectionString: process.env.DATABASE_URL,
        ssl: { rejectUnauthorized: process.env.DB_SSL_INSECURE !== 'true' },
      }
    : {
        host: process.env.DB_HOST || 'localhost',
        port: parseInt(process.env.DB_PORT || '5432', 10),
        user: process.env.DB_USER || 'sport_booking_user',
        password: process.env.DB_PASSWORD || 'sport_booking_pass_2026',
        database: process.env.DB_NAME || 'sport_booking',
      };

  const client = new Client(clientConfig);

  try {
    await client.connect();
    console.log('Подключено к PostgreSQL. Загрузка пользователей и площадок...');

    const usersRes = await client.query(`
      SELECT u.id, u.organization_id, r.name AS role_name
      FROM users u
      JOIN roles r ON u.role_id = r.id
      WHERE r.name IN ('teacher', 'school_admin')
      ORDER BY u.id ASC
    `);

    const venuesRes = await client.query(`
      SELECT id, name, sport_type_id
      FROM venues
      WHERE is_active = true
      ORDER BY id ASC
    `);

    if (usersRes.rowCount === 0 || venuesRes.rowCount === 0) {
      throw new Error('В базе отсутствуют пользователи или активные площадки.');
    }

    const users = usersRes.rows;
    const venues = venuesRes.rows;
    const now = new Date();
    let totalInserted = 0;
    let totalSkippedConflicts = 0;

    // Генерируем на 30 календарных дней вперёд (день 0 = сегодня .. день 29)
    for (let dayOffset = 0; dayOffset < 30; dayOffset++) {
      const targetDate = new Date(now);
      targetDate.setDate(now.getDate() + dayOffset);

      const yyyy = targetDate.getFullYear();
      const mm = String(targetDate.getMonth() + 1).padStart(2, '0');
      const dd = String(targetDate.getDate()).padStart(2, '0');
      const datePrefix = `${yyyy}-${mm}-${dd}`;

      // Проверяем, сколько уже есть активных броней на этот день
      const existingCountRes = await client.query(
        `SELECT COUNT(*)::int AS cnt
         FROM bookings
         WHERE status IN ('confirmed', 'pending')
           AND start_at >= $1::timestamptz
           AND start_at < ($1::timestamptz + INTERVAL '1 day')`,
        [`${datePrefix}T00:00:00+07:00`]
      );
      const existingCount = existingCountRes.rows[0].cnt;
      const targetPerDay = randomInt(3, 5);
      const needed = Math.max(0, targetPerDay - existingCount);

      let insertedToday = 0;
      let attempts = 0;

      while (insertedToday < needed && attempts < 25) {
        attempts++;
        const venue = pickRandom(venues);
        const user = pickRandom(users);
        const startHour = randomInt(9, 18);
        const durationHours = Math.random() < 0.7 ? 1 : 2;
        const endHour = Math.min(20, startHour + durationHours);

        const startAt = `${datePrefix}T${String(startHour).padStart(2, '0')}:00:00+07:00`;
        const endAt = `${datePrefix}T${String(endHour).padStart(2, '0')}:00:00+07:00`;

        // Проверяем пересечение с существующими бронями и блокировками
        const conflictRes = await client.query(
          `SELECT 1 FROM bookings
           WHERE venue_id = $1
             AND status IN ('confirmed', 'pending')
             AND tstzrange(start_at, end_at) && tstzrange($2::timestamptz, $3::timestamptz)
           UNION ALL
           SELECT 1 FROM venue_blocks
           WHERE venue_id = $1
             AND tstzrange(start_at, end_at) && tstzrange($2::timestamptz, $3::timestamptz)
           LIMIT 1`,
          [venue.id, startAt, endAt]
        );

        if (conflictRes.rowCount > 0) {
          totalSkippedConflicts++;
          continue;
        }

        const purposes = PURPOSES_BY_SPORT[venue.sport_type_id] || PURPOSES_BY_SPORT[4];
        const purpose = pickRandom(purposes);
        const participantsCount = randomInt(10, 25);
        const status = Math.random() < 0.8 ? 'confirmed' : 'pending';

        try {
          await client.query(
            `INSERT INTO bookings (venue_id, user_id, organization_id, start_at, end_at, purpose, participants_count, status)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
            [venue.id, user.id, user.organization_id, startAt, endAt, purpose, participantsCount, status]
          );
          insertedToday++;
          totalInserted++;
        } catch (err) {
          if (err.code === '23P01') {
            totalSkippedConflicts++;
          } else {
            throw err;
          }
        }
      }

      console.log(`День ${datePrefix}: уже было ${existingCount}, добавлено ${insertedToday} (итого ${existingCount + insertedToday})`);
    }

    console.log(`\nГотово! Всего добавлено броней: ${totalInserted}. Пропущено пересечений: ${totalSkippedConflicts}.`);
  } catch (err) {
    console.error('Ошибка генерации броней:', err.message);
    process.exit(1);
  } finally {
    await client.end();
  }
}

seedMonthBookings();
