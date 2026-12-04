/**
 * Контроллер аутентификации и профиля пользователя.
 * Обрабатывает регистрацию, вход в систему, получение текущего профиля,
 * редактирование данных профиля, смену пароля и справочники.
 */
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const db = require('../config/db');
const { AppError } = require('../middleware/errorHandler');
const {
  registerSchema,
  loginSchema,
  updateProfileSchema,
  changePasswordSchema,
} = require('../middleware/validate');

function getJwtSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  if (process.env.NODE_ENV === 'test') return 'test_jwt_secret_sportbook';
  throw new AppError('Сервер не настроен: отсутствует секретный ключ JWT_SECRET', 500);
}

// Генерация JWT токена (содержит только неизменяемые реквизиты: id, email, roleId, roleName)
function generateToken(user) {
  return jwt.sign(
    {
      userId: user.id,
      email: user.email,
      roleId: user.role_id,
      roleName: user.role_name,
    },
    getJwtSecret(),
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
}

// Регистрация нового пользователя
async function register(req, res, next) {
  try {
    const { email, password, last_name, first_name, patronymic, phone, role_id, organization_id } = req.body;

    // Проверяем, существует ли пользователь с таким email
    const existing = await db.query('SELECT id FROM users WHERE email = $1', [email]);
    if (existing.rowCount > 0) {
      throw new AppError('Пользователь с таким email уже зарегистрирован в системе', 409);
    }

    // Если указана организация, проверяем её существование
    if (organization_id) {
      const orgCheck = await db.query('SELECT id FROM organizations WHERE id = $1', [organization_id]);
      if (orgCheck.rowCount === 0) {
        throw new AppError('Указанная организация не найдена', 400);
      }
    }

    // Если роль не указана явно, по умолчанию назначаем роль "teacher" (id: 1)
    let assignedRoleId = role_id;
    if (!assignedRoleId) {
      const defaultRole = await db.query("SELECT id FROM roles WHERE name = 'teacher'");
      assignedRoleId = defaultRole.rows[0]?.id || 1;
    }

    // Хэширование пароля через bcrypt (соль 10 раундов)
    const saltRounds = 10;
    const passwordHash = await bcrypt.hash(password, saltRounds);

    const insertResult = await db.query(
      `INSERT INTO users (email, password_hash, last_name, first_name, patronymic, phone, role_id, organization_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, email, last_name, first_name, patronymic, phone, role_id, organization_id, created_at`,
      [email, passwordHash, last_name, first_name, patronymic || null, phone || null, assignedRoleId, organization_id || null]
    );

    const newUser = insertResult.rows[0];

    // Добираем роль, имя организации и собранное full_name для клиента
    const enriched = await db.query(
      `SELECT u.id, u.email, u.last_name, u.first_name, u.patronymic,
              CONCAT_WS(' ', u.last_name, u.first_name, u.patronymic) AS full_name,
              u.phone, u.role_id, r.name AS role_name, 
              u.organization_id, o.name AS organization_name, u.created_at
       FROM users u
       JOIN roles r ON u.role_id = r.id
       LEFT JOIN organizations o ON u.organization_id = o.id
       WHERE u.id = $1`,
      [newUser.id]
    );

    const userData = enriched.rows[0];
    const token = generateToken(userData);

    res.status(201).json({
      success: true,
      message: 'Регистрация успешно завершена',
      data: {
        user: userData,
        token,
      },
    });
  } catch (err) {
    next(err);
  }
}

// Вход в систему (логин)
async function login(req, res, next) {
  try {
    const { email, password } = req.body;

    const result = await db.query(
      `SELECT u.id, u.email, u.password_hash, u.last_name, u.first_name, u.patronymic,
              CONCAT_WS(' ', u.last_name, u.first_name, u.patronymic) AS full_name,
              u.phone, u.role_id, r.name AS role_name, 
              u.organization_id, o.name AS organization_name, u.created_at
       FROM users u
       JOIN roles r ON u.role_id = r.id
       LEFT JOIN organizations o ON u.organization_id = o.id
       WHERE u.email = $1`,
      [email]
    );

    if (result.rowCount === 0) {
      throw new AppError('Неверный адрес электронной почты или пароль', 401);
    }

    const user = result.rows[0];
    const isPasswordValid = await bcrypt.compare(password, user.password_hash);
    if (!isPasswordValid) {
      throw new AppError('Неверный адрес электронной почты или пароль', 401);
    }

    delete user.password_hash;
    const token = generateToken(user);

    res.json({
      success: true,
      message: 'Успешный вход в систему',
      data: {
        user,
        token,
      },
    });
  } catch (err) {
    next(err);
  }
}

// Получение профиля текущего пользователя
async function getMe(req, res, next) {
  try {
    res.json({
      success: true,
      data: {
        user: req.user,
      },
    });
  } catch (err) {
    next(err);
  }
}

// Редактирование профиля пользователя
async function updateProfile(req, res, next) {
  try {
    const { last_name, first_name, patronymic, phone, organization_id } = req.body;

    // Проверяем существование организации, если передан organization_id
    if (organization_id !== undefined && organization_id !== null) {
      const orgCheck = await db.query('SELECT id FROM organizations WHERE id = $1', [organization_id]);
      if (orgCheck.rowCount === 0) {
        throw new AppError('Указанная организация не найдена', 400);
      }
    }

    // Собираем динамический запрос обновления только переданных полей
    const updates = [];
    const values = [];

    if (last_name !== undefined) {
      values.push(last_name);
      updates.push(`last_name = $${values.length}`);
    }
    if (first_name !== undefined) {
      values.push(first_name);
      updates.push(`first_name = $${values.length}`);
    }
    if (patronymic !== undefined) {
      values.push(patronymic);
      updates.push(`patronymic = $${values.length}`);
    }
    if (phone !== undefined) {
      values.push(phone);
      updates.push(`phone = $${values.length}`);
    }
    if (organization_id !== undefined) {
      values.push(organization_id);
      updates.push(`organization_id = $${values.length}`);
    }

    if (updates.length > 0) {
      values.push(req.user.id);
      await db.query(
        `UPDATE users SET ${updates.join(', ')} WHERE id = $${values.length}`,
        values
      );
    }

    // Возвращаем профиль в формате getMe
    const enriched = await db.query(
      `SELECT u.id, u.email, u.last_name, u.first_name, u.patronymic,
              CONCAT_WS(' ', u.last_name, u.first_name, u.patronymic) AS full_name,
              u.phone, u.role_id, r.name AS role_name, 
              u.organization_id, o.name AS organization_name, u.created_at
       FROM users u
       JOIN roles r ON u.role_id = r.id
       LEFT JOIN organizations o ON u.organization_id = o.id
       WHERE u.id = $1`,
      [req.user.id]
    );

    res.json({
      success: true,
      message: 'Данные профиля успешно сохранены',
      data: {
        user: enriched.rows[0],
      },
    });
  } catch (err) {
    next(err);
  }
}

// Смена пароля текущего пользователя
async function changePassword(req, res, next) {
  try {
    const { current_password, new_password } = req.body;

    const userRes = await db.query('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
    if (userRes.rowCount === 0) {
      throw new AppError('Пользователь не найден', 404);
    }

    const isMatch = await bcrypt.compare(current_password, userRes.rows[0].password_hash);
    if (!isMatch) {
      throw new AppError('Текущий пароль указан неверно', 400);
    }

    // Хэшируем новый пароль через bcrypt (10 раундов)
    const newHash = await bcrypt.hash(new_password, 10);
    await db.query('UPDATE users SET password_hash = $1 WHERE id = $2', [newHash, req.user.id]);

    res.json({
      success: true,
      message: 'Пароль успешно изменен',
    });
  } catch (err) {
    next(err);
  }
}

// Справочники для форм регистрации и фильтрации
async function getDictionaries(req, res, next) {
  try {
    const [rolesRes, orgsRes, sportsRes, districtsRes] = await Promise.all([
      db.query('SELECT id, name, description FROM roles ORDER BY id ASC'),
      db.query(`
        SELECT o.id, o.name, o.address, o.phone, o.district_id, d.name AS district, d.bank
        FROM organizations o
        JOIN districts d ON o.district_id = d.id
        ORDER BY o.name ASC
      `),
      db.query('SELECT id, name, description FROM sport_types ORDER BY name ASC'),
      db.query('SELECT id, name, bank FROM districts ORDER BY name ASC'),
    ]);

    res.json({
      success: true,
      data: {
        roles: rolesRes.rows,
        organizations: orgsRes.rows,
        sport_types: sportsRes.rows,
        districts: districtsRes.rows,
      },
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  registerSchema,
  loginSchema,
  updateProfileSchema,
  changePasswordSchema,
  register,
  login,
  getMe,
  updateProfile,
  changePassword,
  getDictionaries,
};
