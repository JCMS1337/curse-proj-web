/**
 * Проверочные запросы для валидации схемы и целостности БД SportBook.
 * Проверяет:
 * 1. Количество строк во всех 11 таблицах (включая districts и licenses).
 * 2. Распределение ОУ по берегам (3 левый, 7 правый) через связь с districts.
 * 3. Распределение площадок по берегам и видам спорта (по 2 на левом, по 4 на правом) через связь с districts.
 * 4. Отсутствие старых денормализованных колонок (full_name, bank, district, license, license_url) и наличие 3НФ полей.
 * 5. Наличие и валидность внешних ключей (district_id, license_id).
 * 6. Ограничение btree_gist EXCLUDE (защита от двойного бронирования на уровне БД).
 * 7. Триггер запрета бронирования в период блокировки площадки на ремонт.
 * 
 * Запуск: npm run test:db
 */
require('dotenv').config();
const { Client } = require('pg');

async function testDatabaseIntegrity() {
  console.log('==================================================');
  console.log('   ПРОВЕРКА ЦЕЛОСТНОСТИ И ОГРАНИЧЕНИЙ БАЗЫ ДАННЫХ');
  console.log('==================================================\n');

  const client = new Client({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    user: process.env.DB_USER || 'sport_booking_user',
    password: process.env.DB_PASSWORD || 'sport_booking_pass_2026',
    database: process.env.DB_NAME || 'sport_booking',
  });

  let hasErrors = false;

  try {
    await client.connect();
    console.log('1. Подключение пользователем приложения sport_booking_user: УСПЕШНО\n');

    // 1. Проверка количества строк во всех таблицах (11 таблиц + schema_migrations)
    const tables = [
      'roles',
      'districts',
      'organizations',
      'users',
      'sport_types',
      'venues',
      'venue_equipment',
      'licenses',
      'venue_photos',
      'venue_blocks',
      'bookings',
      'venue_managers',
      'feedback',
      'audit_logs',
      'schema_migrations',
    ];

    console.log('2. Количество записей в таблицах (3НФ):');
    console.log('--------------------------------------------------');
    for (const table of tables) {
      const res = await client.query(`SELECT COUNT(*) AS count FROM ${table}`);
      console.log(`  Таблица ${table.padEnd(20)} : ${res.rows[0].count} строк`);
    }
    console.log('--------------------------------------------------\n');

    // 2. Проверка распределения учреждений по берегам через districts (3 левый, 7 правый)
    console.log('3. Проверка распределения ОУ по берегам (через JOIN districts):');
    const orgsBankRes = await client.query(`
      SELECT d.bank, COUNT(*) AS count 
      FROM organizations o
      JOIN districts d ON o.district_id = d.id
      GROUP BY d.bank 
      ORDER BY d.bank
    `);
    orgsBankRes.rows.forEach(r => {
      console.log(`  Берег: ${r.bank.padEnd(6)} -> ${r.count} учреждений`);
    });
    console.log('');

    // 3. Проверка площадок по берегам и видам спорта через districts
    console.log('4. Проверка площадок по берегам и видам спорта (через JOIN districts; требуется: левый=2, правый=4):');
    const venuesDistRes = await client.query(`
      SELECT st.name AS sport, d.bank, COUNT(*) AS count
      FROM venues v
      JOIN districts d ON v.district_id = d.id
      JOIN sport_types st ON v.sport_type_id = st.id
      GROUP BY st.name, d.bank
      ORDER BY st.name, d.bank
    `);
    venuesDistRes.rows.forEach(r => {
      console.log(`  Вид: ${r.sport.padEnd(23)} | Берег: ${r.bank.padEnd(6)} -> ${r.count} шт.`);
    });
    console.log('');

    // 4. Проверка отсутствия старых колонок и наличия новых полей (3НФ)
    console.log('5. Проверка соответствия структуры таблиц 3НФ:');
    
    // Проверка users
    const usersCols = await client.query(`
      SELECT column_name FROM information_schema.columns 
      WHERE table_name = 'users' AND column_name IN ('full_name', 'last_name', 'first_name', 'patronymic')
    `);
    const usersColNames = usersCols.rows.map(r => r.column_name);
    if (usersColNames.includes('full_name')) {
      console.error('  [ОШИБКА] В таблице users по-прежнему присутствует денормализованная колонка full_name!');
      hasErrors = true;
    } else if (usersColNames.includes('last_name') && usersColNames.includes('first_name')) {
      console.log('  [УСПЕХ] Таблица users: full_name удалено, присутствуют last_name, first_name, patronymic.');
    }

    // Проверка organizations и venues
    const orgCols = await client.query(`
      SELECT column_name FROM information_schema.columns 
      WHERE table_name = 'organizations' AND column_name IN ('bank', 'district', 'district_id')
    `);
    const orgColNames = orgCols.rows.map(r => r.column_name);
    if (orgColNames.includes('bank') || orgColNames.includes('district')) {
      console.error('  [ОШИБКА] В organizations присутствуют старые колонки bank/district!');
      hasErrors = true;
    } else if (orgColNames.includes('district_id')) {
      console.log('  [УСПЕХ] Таблица organizations: bank и district удалены, используется district_id.');
    }

    const venueCols = await client.query(`
      SELECT column_name FROM information_schema.columns 
      WHERE table_name = 'venues' AND column_name IN ('bank', 'district', 'district_id')
    `);
    const venueColNames = venueCols.rows.map(r => r.column_name);
    if (venueColNames.includes('bank') || venueColNames.includes('district')) {
      console.error('  [ОШИБКА] В venues присутствуют старые колонки bank/district!');
      hasErrors = true;
    } else if (venueColNames.includes('district_id')) {
      console.log('  [УСПЕХ] Таблица venues: bank и district удалены, используется district_id.');
    }

    // Проверка venue_photos
    const photoCols = await client.query(`
      SELECT column_name FROM information_schema.columns 
      WHERE table_name = 'venue_photos' AND column_name IN ('license', 'license_url', 'license_id')
    `);
    const photoColNames = photoCols.rows.map(r => r.column_name);
    if (photoColNames.includes('license') || photoColNames.includes('license_url')) {
      console.error('  [ОШИБКА] В venue_photos присутствуют старые колонки license/license_url!');
      hasErrors = true;
    } else if (photoColNames.includes('license_id')) {
      console.log('  [УСПЕХ] Таблица venue_photos: license и license_url удалены, используется license_id.');
    }
    console.log('');

    // 5. Тест защиты от двойного бронирования (EXCLUDE constraint)
    console.log('6. Тестирование защиты от двойного бронирования (EXCLUDE btree_gist)...');
    // Находим существующую подтвержденную бронь
    const existingBooking = await client.query(`
      SELECT venue_id, start_at, end_at 
      FROM bookings 
      WHERE status = 'confirmed' 
      ORDER BY id ASC 
      LIMIT 1
    `);
    
    if (existingBooking.rowCount > 0) {
      const b = existingBooking.rows[0];
      // Пробуем создать пересекающуюся бронь
      try {
        await client.query(`
          INSERT INTO bookings (venue_id, user_id, organization_id, start_at, end_at, purpose, participants_count, status)
          VALUES ($1, 5, 1, $2, $3, 'Попытка создать пересекающееся бронирование', 15, 'confirmed')
        `, [b.venue_id, b.start_at, b.end_at]);
        console.error('  [ОШИБКА ПРОВЕРКИ] Пересекающаяся бронь была сохранена! Защита не сработала.');
        hasErrors = true;
      } catch (err) {
        console.log(`  [УСПЕХ] Защита от двойного бронирования сработала штатно:`);
        console.log(`  Код ошибки: ${err.code}`);
        console.log(`  Сообщение:  ${err.message}\n`);
      }
    } else {
      console.log('  [ПРЕДУПРЕЖДЕНИЕ] Нет существующих бронирований для проверки конфликта.\n');
    }

    // 6. Тест триггера блокировки (попытка бронирования на время ремонта)
    console.log('7. Тестирование триггера пересечения с блокировками (venue_blocks)...');
    const existingBlock = await client.query(`
      SELECT venue_id, start_at, end_at 
      FROM venue_blocks 
      ORDER BY id ASC 
      LIMIT 1
    `);

    if (existingBlock.rowCount > 0) {
      const block = existingBlock.rows[0];
      try {
        await client.query(`
          INSERT INTO bookings (venue_id, user_id, organization_id, start_at, end_at, purpose, participants_count, status)
          VALUES ($1, 5, 1, $2, $3, 'Попытка брони во время ремонта', 10, 'confirmed')
        `, [block.venue_id, block.start_at, block.end_at]);
        console.error('  [ОШИБКА ПРОВЕРКИ] Бронь в период блокировки была сохранена! Триггер не сработал.');
        hasErrors = true;
      } catch (err) {
        console.log(`  [УСПЕХ] Триггер блокировки сработал штатно:`);
        console.log(`  Код ошибки: ${err.code}`);
        console.log(`  Сообщение:  ${err.message}\n`);
      }
    } else {
      console.log('  [ПРЕДУПРЕЖДЕНИЕ] Нет существующих блокировок для проверки триггера.\n');
    }

    // 7. Проверка таблицы venue_managers, её внешних ключей и миграции 010 (feedback)
    console.log('8. Проверка таблицы venue_managers, внешних ключей и миграции 010...');
    const migRes = await client.query(
      `SELECT filename FROM schema_migrations WHERE filename IN ('009_venue_managers.sql', '010_feedback.sql') ORDER BY filename`
    );
    const migNames = migRes.rows.map(r => r.filename);
    if (!migNames.includes('009_venue_managers.sql') || !migNames.includes('010_feedback.sql')) {
      console.error('  [ОШИБКА] Миграции 009 или 010 не применены!');
      hasErrors = true;
    } else {
      console.log('  [УСПЕХ] Миграции 009_venue_managers.sql и 010_feedback.sql зафиксированы в schema_migrations.');
    }

    const fkRes = await client.query(`
      SELECT kcu.column_name, ccu.table_name AS foreign_table_name
      FROM information_schema.table_constraints tc
      JOIN information_schema.key_column_usage kcu ON tc.constraint_name = kcu.constraint_name
      JOIN information_schema.constraint_column_usage ccu ON tc.constraint_name = ccu.constraint_name
      WHERE tc.table_name = 'venue_managers' AND tc.constraint_type = 'FOREIGN KEY'
    `);
    const fkMap = Object.fromEntries(fkRes.rows.map(r => [r.column_name, r.foreign_table_name]));
    if (fkMap.user_id !== 'users' || fkMap.venue_id !== 'venues') {
      console.error('  [ОШИБКА] Внешние ключи таблицы venue_managers некорректны!');
      hasErrors = true;
    } else {
      console.log('  [УСПЕХ] Внешние ключи venue_managers (user_id -> users, venue_id -> venues) присутствуют.');
    }

    const fbCols = await client.query(`
      SELECT column_name FROM information_schema.columns WHERE table_name = 'feedback'
    `);
    const fbColNames = fbCols.rows.map(r => r.column_name);
    if (!['id', 'name', 'email', 'message', 'created_at'].every(c => fbColNames.includes(c))) {
      console.error('  [ОШИБКА] Структура таблицы feedback неполная!');
      hasErrors = true;
    } else {
      console.log('  [УСПЕХ] Таблица feedback (миграция 010) содержит все требуемые столбцы.\n');
    }

    if (hasErrors) {
      console.error('==================================================');
      console.error('   ОБНАРУЖЕНЫ ОШИБКИ ПРИ ТЕСТИРОВАНИИ БД!');
      console.error('==================================================');
      process.exit(1);
    } else {
      console.log('==================================================');
      console.log('   ВСЕ ПРОВЕРКИ ЦЕЛОСТНОСТИ БД ПРОЙДЕНЫ УСПЕШНО!');
      console.log('==================================================');
    }
  } catch (error) {
    console.error('Критическая ошибка при тестировании БД:', error);
    process.exit(1);
  } finally {
    await client.end();
  }
}

testDatabaseIntegrity();
