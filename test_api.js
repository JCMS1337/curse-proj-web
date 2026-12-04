/**
 * Скрипт автоматизированного тестирования REST API SportBook.
 * Проверяет эндпоинты, авторизацию, фильтрацию по берегам/районам/видам спорта,
 * разграничение прав и аппаратную обработку конфликтов 409.
 */
process.env.NODE_ENV = 'test';
const http = require('http');
const app = require('./server');

let server;
const PORT = 3001; // Тестовый порт

function request(options, data = null) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: 'localhost',
        port: PORT,
        ...options,
        headers: {
          'Content-Type': 'application/json',
          ...(options.headers || {}),
        },
      },
      (res) => {
        let body = '';
        res.on('data', (chunk) => (body += chunk));
        res.on('end', () => {
          try {
            const parsed = body ? JSON.parse(body) : null;
            resolve({ status: res.statusCode, data: parsed });
          } catch (e) {
            resolve({ status: res.statusCode, raw: body });
          }
        });
      }
    );

    req.on('error', reject);
    if (data) {
      req.write(JSON.stringify(data));
    }
    req.end();
  });
}

async function runTests() {
  console.log('==================================================');
  console.log('        ТЕСТИРОВАНИЕ REST API SPORTBOOK          ');
  console.log('==================================================\n');

  server = app.listen(PORT);

  try {
    // 1. Health check
    console.log('1. Проверка эндпоинта /api/health...');
    const health = await request({ path: '/api/health', method: 'GET' });
    console.log(`   Статус: ${health.status}, Сервис: ${health.data.service}`);
    if (health.data.service !== 'SportBook') {
      throw new Error(`Ожидался сервис "SportBook", получено "${health.data.service}"`);
    }

    // 2. Справочник видов спорта
    console.log('\n2. Проверка справочника видов спорта (/api/sport-types)...');
    const sportTypesRes = await request({ path: '/api/sport-types', method: 'GET' });
    const sportTypes = sportTypesRes.data.data || [];
    console.log(`   Статус: ${sportTypesRes.status}, видов спорта: ${sportTypes.length}`);
    const stNames = sportTypes.map(s => s.name);
    console.log(`   Виды спорта в БД: ${stNames.join(', ')}`);
    if (!stNames.includes('Легкая атлетика')) {
      throw new Error('Вид спорта "Легкая атлетика" не найден в /api/sport-types');
    }

    // 3. Аутентификация
    console.log('\n3. Проверка авторизации...');
    const invalidLogin = await request(
      { path: '/api/auth/login', method: 'POST' },
      { email: 'teacher@school22.ru', password: 'wrongpassword' }
    );
    console.log(`   Попытка входа с неверным паролем: статус ${invalidLogin.status} (ожидаем 401: "${invalidLogin.data.error}")`);

    const teacherLogin = await request(
      { path: '/api/auth/login', method: 'POST' },
      { email: 'teacher@school22.ru', password: 'password123' }
    );
    const teacherToken = teacherLogin.data.data.token;
    console.log(`   Успешный вход учителя: статус ${teacherLogin.status}, роль: ${teacherLogin.data.data.user.role_name}`);

    const adminLogin = await request(
      { path: '/api/auth/login', method: 'POST' },
      { email: 'sysadmin@booking.nsk.ru', password: 'password123' }
    );
    const adminToken = adminLogin.data.data.token;
    console.log(`   Успешный вход администратора: статус ${adminLogin.status}, роль: ${adminLogin.data.data.user.role_name}`);

    // 4. Профиль пользователя (/api/auth/me)
    console.log('\n4. Проверка получения профиля (/api/auth/me)...');
    const meRes = await request({
      path: '/api/auth/me',
      method: 'GET',
      headers: { Authorization: `Bearer ${teacherToken}` },
    });
    console.log(`   Пользователь: ${meRes.data.data.user.full_name}, Организация: ${meRes.data.data.user.organization_name}`);

    // 5. Каталог площадок и фильтры (берег, район, вид спорта, лимит)
    console.log('\n5. Проверка каталога площадок и фильтров (/api/venues)...');
    const venuesRes = await request({ path: '/api/venues', method: 'GET' });
    console.log(`   Всего площадок в каталоге: ${venuesRes.data.count}`);

    const leftBankRes = await request({ path: '/api/venues?bank=left', method: 'GET' });
    console.log(`   Площадок на левом берегу: ${leftBankRes.data.count} (ожидаем 10)`);
    if (leftBankRes.data.count !== 10) {
      throw new Error(`Ожидалось 10 площадок на левом берегу, получено ${leftBankRes.data.count}`);
    }

    const rightBankRes = await request({ path: '/api/venues?bank=right', method: 'GET' });
    console.log(`   Площадок на правом берегу: ${rightBankRes.data.count} (ожидаем 20)`);
    if (rightBankRes.data.count !== 20) {
      throw new Error(`Ожидалось 20 площадок на правом берегу, получено ${rightBankRes.data.count}`);
    }

    const athleticsRes = await request({ path: '/api/venues?sport_type_id=5', method: 'GET' });
    console.log(`   Площадок с видом "Легкая атлетика": ${athleticsRes.data.count} (ожидаем 6)`);

    const limit3Res = await request({ path: '/api/venues?sport_type_id=1&limit=3', method: 'GET' });
    console.log(`   Запрос с limit=3: возвращено карточек ${limit3Res.data.data.length} (ожидаем 3)`);
    if (limit3Res.data.data.length !== 3) {
      throw new Error(`Ожидалось 3 карточки при limit=3, получено ${limit3Res.data.data.length}`);
    }

    const districtRes = await request({ path: `/api/venues?district=${encodeURIComponent('Центральный')}`, method: 'GET' });
    console.log(`   Площадок в Центральном районе: ${districtRes.data.count}`);

    const venueDetail = await request({ path: '/api/venues/1', method: 'GET' });
    console.log(`   Детали площадки 1: "${venueDetail.data.data.name}", берег: ${venueDetail.data.data.bank}, район: ${venueDetail.data.data.district}`);
    const vPhotos = venueDetail.data.data.photos || [];
    console.log(`   Фотографий у площадки 1: ${vPhotos.length}, первое фото реальное: ${vPhotos[0]?.is_real}, автор: "${vPhotos[0]?.author}"`);
    if (!vPhotos[0]?.is_real || !vPhotos[0]?.author || !vPhotos[0]?.license) {
      throw new Error('Первое фото площадки 1 должно быть реальным с указанием автора и лицензии!');
    }

    const creditsRes = await request({ path: '/api/venues/credits', method: 'GET' });
    console.log(`   Эндпоинт /api/venues/credits: статус ${creditsRes.status}, фото с лицензиями: ${creditsRes.data.count}`);
    if (creditsRes.status !== 200 || !creditsRes.data.data.length) {
      throw new Error('Ошибка получения списка источников фото (/api/venues/credits)');
    }

    // 6. Проверка доступности (/api/venues/:id/availability) — без персональных данных (п. 4.1.2 ТЗ)
    console.log('\n6. Проверка доступности площадки (/api/venues/1/availability)...');
    const availRes = await request({ path: '/api/venues/1/availability', method: 'GET' });
    console.log(`   Найдено бронирований в периоде: ${availRes.data.data.bookings.length}`);
    for (const b of availRes.data.data.bookings) {
      const forbiddenFields = ['purpose', 'organization_name', 'booked_by', 'last_name', 'first_name', 'patronymic', 'user_id', 'organization_id'];
      for (const f of forbiddenFields) {
        if (Object.prototype.hasOwnProperty.call(b, f)) {
          throw new Error(`В публичном /availability обнаружено запрещённое поле "${f}"`);
        }
      }
    }
    for (const blk of availRes.data.data.blocks) {
      if (Object.prototype.hasOwnProperty.call(blk, 'note')) {
        throw new Error('В публичном /availability обнаружено запрещённое поле "note"');
      }
    }
    console.log('   [УСПЕХ] Персональные данные, цель занятия и примечания в /availability отсутствуют.');

    // 7. Бронирование и тест конфликта времени (409 Conflict)
    console.log('\n7. Проверка создания бронирования и обработки конфликта (409)...');
    const futureDate = new Date();
    futureDate.setDate(futureDate.getDate() + 15);
    const startAt = new Date(futureDate.setHours(10, 0, 0, 0)).toISOString();
    const endAt = new Date(futureDate.setHours(12, 0, 0, 0)).toISOString();

    const newBooking = await request(
      {
        path: '/api/bookings',
        method: 'POST',
        headers: { Authorization: `Bearer ${teacherToken}` },
      },
      {
        venue_id: 1,
        start_at: startAt,
        end_at: endAt,
        purpose: 'Тестовый урок физкультуры по футболу',
        participants_count: 22,
      }
    );
    console.log(`   Создание брони: статус ${newBooking.status}, ID брони: ${newBooking.data.data.id}`);

    // Попытка создать повторную бронь на тот же интервал
    const conflictBooking = await request(
      {
        path: '/api/bookings',
        method: 'POST',
        headers: { Authorization: `Bearer ${teacherToken}` },
      },
      {
        venue_id: 1,
        start_at: startAt,
        end_at: endAt,
        purpose: 'Повторное пересекающееся бронирование',
        participants_count: 18,
      }
    );
    console.log(`   Попытка двойного бронирования: статус ${conflictBooking.status} (ожидаем 409: "${conflictBooking.data.error}")`);
    if (conflictBooking.status !== 409) {
      throw new Error(`Ожидался статус 409, получено ${conflictBooking.status}`);
    }

    // 8. Отмена созданной тестовой брони
    console.log('\n8. Отмена бронирования (DELETE /api/bookings/:id)...');
    const cancelRes = await request({
      path: `/api/bookings/${newBooking.data.data.id}`,
      method: 'DELETE',
      headers: { Authorization: `Bearer ${teacherToken}` },
    });
    console.log(`   Отмена брони: статус ${cancelRes.status}, новый статус: ${cancelRes.data.data.status}`);

    // 9. Проверка ролевой модели (RBAC)
    console.log('\n9. Проверка разграничения прав доступа (RBAC)...');
    const forbiddenRes = await request({
      path: '/api/admin/users',
      method: 'GET',
      headers: { Authorization: `Bearer ${teacherToken}` },
    });
    console.log(`   Попытка доступа учителя к /api/admin/users: статус ${forbiddenRes.status} (ожидаем 403: "${forbiddenRes.data.error}")`);

    const adminUsersRes = await request({
      path: '/api/admin/users',
      method: 'GET',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    console.log(`   Доступ администратора к /api/admin/users: статус ${adminUsersRes.status}, пользователей в системе: ${adminUsersRes.data.data.length}`);

    // 10. Тестирование редактирования профиля и смены пароля (Часть Б)
    console.log('\n10. Тестирование редактирования профиля и смены пароля...');

    // 10.1. PATCH /api/auth/profile без токена
    console.log('   10.1. Проверка PATCH /api/auth/profile без токена (ожидаем 401)...');
    const noTokenProfile = await request({
      path: '/api/auth/profile',
      method: 'PATCH',
    }, { first_name: 'Пётр' });
    console.log(`   Статус: ${noTokenProfile.status}`);
    if (noTokenProfile.status !== 401) {
      throw new Error(`Ожидался статус 401 без токена, получено ${noTokenProfile.status}`);
    }

    // 10.2. Слишком короткое имя (ожидаем 400)
    console.log('   10.2. Проверка валидации: слишком короткое имя (ожидаем 400)...');
    const shortNameRes = await request({
      path: '/api/auth/profile',
      method: 'PATCH',
      headers: { Authorization: `Bearer ${teacherToken}` },
    }, { first_name: 'А' });
    console.log(`   Статус: ${shortNameRes.status}`);
    if (shortNameRes.status !== 400) {
      throw new Error(`Ожидался статус 400 для короткого имени, получено ${shortNameRes.status}`);
    }

    // 10.3. Несуществующий organization_id (ожидаем 400)
    console.log('   10.3. Проверка несуществующего organization_id (ожидаем 400)...');
    const badOrgRes = await request({
      path: '/api/auth/profile',
      method: 'PATCH',
      headers: { Authorization: `Bearer ${teacherToken}` },
    }, { organization_id: 999999 });
    console.log(`   Статус: ${badOrgRes.status}`);
    if (badOrgRes.status !== 400) {
      throw new Error(`Ожидался статус 400 для несуществующего organization_id, получено ${badOrgRes.status}`);
    }

    // 10.4. Успешное изменение фамилии, имени, отчества и телефона учителя
    console.log('   10.4. Успешное изменение фамилии, имени, отчества и телефона...');
    const updateProfileRes = await request({
      path: '/api/auth/profile',
      method: 'PATCH',
      headers: { Authorization: `Bearer ${teacherToken}` },
    }, {
      last_name: 'Иванов-Северный',
      first_name: 'Иван',
      patronymic: 'Петрович',
      phone: '+7 (913) 999-88-77',
      organization_id: 4,
    });
    console.log(`   Статус: ${updateProfileRes.status}, сообщение: ${updateProfileRes.data.message}`);
    if (updateProfileRes.status !== 200) {
      throw new Error(`Ожидался статус 200 при обновлении профиля, получено ${updateProfileRes.status}`);
    }

    // Проверка через GET /api/auth/me
    const verifyMeRes = await request({
      path: '/api/auth/me',
      method: 'GET',
      headers: { Authorization: `Bearer ${teacherToken}` },
    });
    const updatedUser = verifyMeRes.data.data.user;
    console.log(`   Проверка GET /api/auth/me: last_name="${updatedUser.last_name}", first_name="${updatedUser.first_name}", patronymic="${updatedUser.patronymic}", full_name="${updatedUser.full_name}"`);
    if (
      updatedUser.last_name !== 'Иванов-Северный' ||
      updatedUser.first_name !== 'Иван' ||
      updatedUser.patronymic !== 'Петрович' ||
      updatedUser.full_name !== 'Иванов-Северный Иван Петрович'
    ) {
      throw new Error('Данные профиля или собранное full_name не соответствуют ожидаемым');
    }

    // 10.5. Регистрация без отчества проходит успешно
    console.log('   10.5. Регистрация нового пользователя без отчества (ожидаем 201)...');
    const testRegEmail = `test_no_patronymic_${Date.now()}@school.ru`;
    const regRes = await request({
      path: '/api/auth/register',
      method: 'POST',
    }, {
      email: testRegEmail,
      password: 'password123',
      last_name: 'Соколов',
      first_name: 'Алексей',
      patronymic: null,
      phone: '+7 (913) 777-66-55',
      organization_id: 1,
    });
    console.log(`   Статус регистрации: ${regRes.status}, full_name: "${regRes.data.data.user.full_name}"`);
    if (regRes.status !== 201 || regRes.data.data.user.full_name !== 'Соколов Алексей') {
      throw new Error('Ошибка регистрации пользователя без отчества');
    }
    // Удаляем временного пользователя
    const dbInst = require('./src/config/db');
    await dbInst.query('DELETE FROM users WHERE email = $1', [testRegEmail]);

    // 10.6. PATCH /api/auth/password с неверным текущим паролем
    console.log('   10.6. Смена пароля с неверным текущим паролем (ожидаем 400)...');
    const wrongPassRes = await request({
      path: '/api/auth/password',
      method: 'PATCH',
      headers: { Authorization: `Bearer ${teacherToken}` },
    }, {
      current_password: 'incorrectPassword123',
      new_password: 'newSecretPassword123',
    });
    console.log(`   Статус: ${wrongPassRes.status}, ошибка: "${wrongPassRes.data.error}"`);
    if (wrongPassRes.status !== 400) {
      throw new Error(`Ожидался статус 400 при неверном текущем пароле, получено ${wrongPassRes.status}`);
    }

    // 10.7. Успешная смена пароля
    console.log('   10.7. Успешная смена пароля на новый...');
    const changePassRes = await request({
      path: '/api/auth/password',
      method: 'PATCH',
      headers: { Authorization: `Bearer ${teacherToken}` },
    }, {
      current_password: 'password123',
      new_password: 'newSecretPassword123',
    });
    console.log(`   Статус смены пароля: ${changePassRes.status}`);
    if (changePassRes.status !== 200) {
      throw new Error(`Ожидался статус 200 при смене пароля, получено ${changePassRes.status}`);
    }

    // Вход с новым паролем проходит
    console.log('   Проверка входа с новым паролем (ожидаем 200)...');
    const newLoginRes = await request({
      path: '/api/auth/login',
      method: 'POST',
    }, {
      email: 'teacher@school22.ru',
      password: 'newSecretPassword123',
    });
    console.log(`   Статус: ${newLoginRes.status}`);
    if (newLoginRes.status !== 200) {
      throw new Error(`Ожидался статус 200 при входе с новым паролем, получено ${newLoginRes.status}`);
    }

    // Вход со старым паролем возвращает 401
    console.log('   Проверка входа со старым паролем (ожидаем 401)...');
    const oldLoginRes = await request({
      path: '/api/auth/login',
      method: 'POST',
    }, {
      email: 'teacher@school22.ru',
      password: 'password123',
    });
    console.log(`   Статус: ${oldLoginRes.status}`);
    if (oldLoginRes.status !== 401) {
      throw new Error(`Ожидался статус 401 при входе со старым паролем, получено ${oldLoginRes.status}`);
    }

    // 10.8. Возврат профиля и пароля тестового учителя к исходным значениям
    console.log('   10.8. Восстановление исходного профиля и пароля тестового пользователя...');
    const activeTeacherToken = newLoginRes.data.data.token;
    await request({
      path: '/api/auth/profile',
      method: 'PATCH',
      headers: { Authorization: `Bearer ${activeTeacherToken}` },
    }, {
      last_name: 'Иванов',
      first_name: 'Иван',
      patronymic: 'Иванович',
      phone: '+7 (913) 111-22-33',
      organization_id: 4,
    });

    await request({
      path: '/api/auth/password',
      method: 'PATCH',
      headers: { Authorization: `Bearer ${activeTeacherToken}` },
    }, {
      current_password: 'newSecretPassword123',
      new_password: 'password123',
    });
    console.log('   Исходные данные профиля и пароль успешно восстановлены.');

    // 11. Расширенные проверки (время, перенос, блокировки, статусы, venue_manager, audit_logs, feedback)
    console.log('\n11. Расширенные проверки бизнес-логики и безопасности...');
    const db = require('./src/config/db');
    const pad = (n) => String(n).padStart(2, '0');
    const dayPlus = (days) => {
      const d = new Date(Date.now() + days * 86400000);
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    };
    const testDate1 = dayPlus(20);
    const testDate2 = dayPlus(21);

    // 11.1. Бронь в прошлом -> 400
    const pastDate = dayPlus(-2);
    const pastRes = await request(
      { path: '/api/bookings', method: 'POST', headers: { Authorization: `Bearer ${teacherToken}` } },
      { venue_id: 1, start_at: `${pastDate}T10:00:00+07:00`, end_at: `${pastDate}T11:00:00+07:00`, purpose: 'Прошлое время', participants_count: 10 }
    );
    if (pastRes.status !== 400) throw new Error(`Ожидался статус 400 для брони в прошлом, получено ${pastRes.status}`);
    console.log(`   11.1. Бронь в прошлом отклонена: статус ${pastRes.status}`);

    // 11.2. Бронь вне 08:00-22:00 -> 400
    const outsideRes = await request(
      { path: '/api/bookings', method: 'POST', headers: { Authorization: `Bearer ${teacherToken}` } },
      { venue_id: 1, start_at: `${testDate1}T21:30:00+07:00`, end_at: `${testDate1}T22:30:00+07:00`, purpose: 'Вне рабочего времени', participants_count: 10 }
    );
    if (outsideRes.status !== 400) throw new Error(`Ожидался статус 400 для времени вне 08:00-22:00, получено ${outsideRes.status}`);
    console.log(`   11.2. Бронь вне 08:00-22:00 отклонена: статус ${outsideRes.status}`);

    // 11.3. Создаём две брони для проверки переноса, 400 (<30 мин), 409 при пересечении и смены статуса
    const b1Res = await request(
      { path: '/api/bookings', method: 'POST', headers: { Authorization: `Bearer ${teacherToken}` } },
      { venue_id: 1, start_at: `${testDate1}T10:00:00+07:00`, end_at: `${testDate1}T11:00:00+07:00`, purpose: 'Тест переноса 1', participants_count: 15 }
    );
    const b2Res = await request(
      { path: '/api/bookings', method: 'POST', headers: { Authorization: `Bearer ${teacherToken}` } },
      { venue_id: 1, start_at: `${testDate1}T12:00:00+07:00`, end_at: `${testDate1}T13:00:00+07:00`, purpose: 'Тест переноса 2', participants_count: 15 }
    );
    const b1Id = b1Res.data.data.id;
    const b2Id = b2Res.data.data.id;

    const shortResched = await request(
      { path: `/api/bookings/${b1Id}`, method: 'PATCH', headers: { Authorization: `Bearer ${teacherToken}` } },
      { start_at: `${testDate1}T14:00:00+07:00`, end_at: `${testDate1}T14:15:00+07:00` }
    );
    if (shortResched.status !== 400) throw new Error(`Ожидался статус 400 для интервала < 30 мин, получено ${shortResched.status}`);
    console.log(`   11.3. Перенос на интервал < 30 мин отклонён: статус ${shortResched.status}`);

    const overlapResched = await request(
      { path: `/api/bookings/${b1Id}`, method: 'PATCH', headers: { Authorization: `Bearer ${teacherToken}` } },
      { start_at: `${testDate1}T12:00:00+07:00`, end_at: `${testDate1}T13:00:00+07:00` }
    );
    if (overlapResched.status !== 409) throw new Error(`Ожидался статус 409 при переносе на занятый слот, получено ${overlapResched.status}`);
    console.log(`   11.4. Перенос на занятый слот вернул 409 Conflict.`);

    const okResched = await request(
      { path: `/api/bookings/${b1Id}`, method: 'PATCH', headers: { Authorization: `Bearer ${teacherToken}` } },
      { start_at: `${testDate2}T10:00:00+07:00`, end_at: `${testDate2}T11:00:00+07:00` }
    );
    if (okResched.status !== 200) throw new Error(`Ожидался статус 200 при успешном переносе, получено ${okResched.status}`);
    console.log(`   11.5. Успешный перенос брони #${b1Id}: статус ${okResched.status}`);

    // 11.6. Смена статуса брони администратором
    const statusRes = await request(
      { path: `/api/admin/bookings/${b1Id}/status`, method: 'PATCH', headers: { Authorization: `Bearer ${adminToken}` } },
      { status: 'pending' }
    );
    if (statusRes.status !== 200 || statusRes.data.data.status !== 'pending') {
      throw new Error(`Ожидался статус 200 и pending, получено ${statusRes.status}`);
    }
    console.log(`   11.6. Статус брони #${b1Id} изменён администратором на "pending".`);

    // 11.7. Создание, изменение и снятие блокировки администратором
    const blkCreate = await request(
      { path: '/api/admin/blocks', method: 'POST', headers: { Authorization: `Bearer ${adminToken}` } },
      { venue_id: 2, start_at: `${testDate2}T09:00:00+07:00`, end_at: `${testDate2}T12:00:00+07:00`, reason: 'Тестовый ремонт', note: 'Тест' }
    );
    if (blkCreate.status !== 201) throw new Error(`Ошибка создания блокировки: ${blkCreate.status}`);
    const blkId = blkCreate.data.data.id;

    const blkUpdate = await request(
      { path: `/api/admin/blocks/${blkId}`, method: 'PUT', headers: { Authorization: `Bearer ${adminToken}` } },
      { reason: 'Обновлённый ремонт' }
    );
    if (blkUpdate.status !== 200 || blkUpdate.data.data.reason !== 'Обновлённый ремонт') {
      throw new Error(`Ошибка изменения блокировки: ${blkUpdate.status}`);
    }

    const blkDelete = await request(
      { path: `/api/admin/blocks/${blkId}`, method: 'DELETE', headers: { Authorization: `Bearer ${adminToken}` } }
    );
    if (blkDelete.status !== 200) throw new Error(`Ошибка снятия блокировки: ${blkDelete.status}`);
    console.log(`   11.7. Создание, изменение и снятие блокировки #${blkId} выполнены успешно.`);

    // 11.8. Проверка прав venue_manager (своя площадка -> 200, чужая -> 403)
    const mgrLogin = await request(
      { path: '/api/auth/login', method: 'POST' },
      { email: 'manager@sportnsk.ru', password: 'password123' }
    );
    const mgrToken = mgrLogin.data.data.token;

    const mgrForbidden = await request(
      { path: '/api/admin/venues/10', method: 'PUT', headers: { Authorization: `Bearer ${mgrToken}` } },
      { dimensions: '99x99 м' }
    );
    if (mgrForbidden.status !== 403) throw new Error(`Ожидался статус 403 для чужой площадки, получено ${mgrForbidden.status}`);

    const origVenue1 = await request({ path: '/api/venues/1', method: 'GET' });
    const origDim = origVenue1.data.data.dimensions;
    const mgrAllowed = await request(
      { path: '/api/admin/venues/1', method: 'PUT', headers: { Authorization: `Bearer ${mgrToken}` } },
      { dimensions: origDim }
    );
    if (mgrAllowed.status !== 200) throw new Error(`Ожидался статус 200 для своей площадки, получено ${mgrAllowed.status}`);
    console.log(`   11.8. Разграничение прав venue_manager: чужая площадка -> 403, своя -> 200.`);

    // 11.9. Проверка пополнения журнала audit_logs
    const logsRes = await request({ path: '/api/admin/logs?limit=10', method: 'GET', headers: { Authorization: `Bearer ${adminToken}` } });
    if (logsRes.status !== 200 || !(logsRes.data.data || []).length) {
      throw new Error('Журнал audit_logs пуст после административных действий');
    }
    console.log(`   11.9. Журнал audit_logs пополнен (получено записей: ${logsRes.data.data.length}).`);

    // 11.10. Проверка POST /api/feedback и GET /api/admin/feedback
    const fbRes = await request(
      { path: '/api/feedback', method: 'POST' },
      { name: 'Тестовый Отправитель', email: 'feedback-test@school.ru', message: 'Тестовое обращение по работе системы' }
    );
    if (fbRes.status !== 201) throw new Error(`Ожидался статус 201 для POST /api/feedback, получено ${fbRes.status}`);
    const fbId = fbRes.data.data.id;
    const fbListRes = await request({ path: '/api/admin/feedback', method: 'GET', headers: { Authorization: `Bearer ${adminToken}` } });
    if (fbListRes.status !== 200 || !(fbListRes.data.data || []).some(f => f.id === fbId)) {
      throw new Error('Созданное обращение не найдено в GET /api/admin/feedback');
    }
    console.log(`   11.10. Форма обратной связи POST /api/feedback (201) и просмотр в админ-панели работают.`);

    // Очистка тестовых записей для возврата БД в исходное состояние
    await db.query('DELETE FROM bookings WHERE id IN ($1, $2, $3)', [newBooking.data.data.id, b1Id, b2Id]);
    await db.query('DELETE FROM feedback WHERE id = $1', [fbId]);
    await db.query("DELETE FROM users WHERE email LIKE 'test_no_patronymic_%@school.ru'");
    console.log('   Тестовые записи удалены, база возвращена в исходное состояние.');

    console.log('\n==================================================');
    console.log('   ВСЕ ТЕСТЫ REST API УСПЕШНО ПРОЙДЕНЫ!');
    console.log('==================================================');
  } catch (err) {
    console.error('Ошибка при тестировании API:', err);
    process.exit(1);
  } finally {
    server.close();
    const db = require('./src/config/db');
    await db.pool.end();
    process.exit(0);
  }
}

runTests();
