/**
 * Middleware валидации входящих данных запроса с использованием схем Zod.
 */
const { z } = require('zod');

function validate(schema) {
  return (req, res, next) => {
    try {
      if (schema.body) {
        req.body = schema.body.parse(req.body);
      }
      if (schema.query) {
        req.query = schema.query.parse(req.query);
      }
      if (schema.params) {
        req.params = schema.params.parse(req.params);
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

// Валидатор строковых полей фамилии и имени (2-100 символов после обрезки пробелов, буквы, пробел, дефис, апостроф)
function createNameSchema(fieldName) {
  return z.string({ required_error: `${fieldName} обязательно для заполнения` })
    .transform(val => (typeof val === 'string' ? val.trim() : ''))
    .refine(val => val.length >= 2 && val.length <= 100, {
      message: `${fieldName} должно содержать от 2 до 100 символов`,
    })
    .refine(val => /^[\p{L}\s'-]+$/u.test(val), {
      message: `${fieldName} может содержать только буквы, пробел, дефис и апостроф`,
    });
}

// Поле отчества (необязательно, пустая строка или null означают отсутствие)
const patronymicSchema = z.union([z.string(), z.null(), z.undefined()])
  .transform(val => {
    if (!val || typeof val !== 'string') return null;
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed : null;
  })
  .refine(val => {
    if (val === null) return true;
    return val.length <= 100 && /^[\p{L}\s'-]+$/u.test(val);
  }, {
    message: 'Отчество может содержать до 100 символов (буквы, пробел, дефис и апостроф)',
  });

// Поле телефона (необязательно, пустая строка или null очищают; иначе от 10 до 15 цифр, допустимы пробелы, скобки, дефис и «+»)
const phoneSchema = z.union([z.string(), z.null(), z.undefined()])
  .transform(val => {
    if (!val || typeof val !== 'string') return null;
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed : null;
  })
  .refine(val => {
    if (val === null) return true;
    if (!/^[0-9+() \-]+$/.test(val)) return false;
    const digits = val.replace(/\D/g, '');
    return digits.length >= 10 && digits.length <= 15;
  }, {
    message: 'Телефон должен содержать от 10 до 15 цифр (допустимы цифры, пробелы, скобки, дефис и «+»)',
  });

// Поле идентификатора организации (необязательно, положительное целое или null)
const organizationIdSchema = z.union([z.coerce.number().int().positive(), z.null(), z.undefined()])
  .transform(val => (val && Number(val) > 0 ? Number(val) : null));

// Схема регистрации
const registerSchema = {
  body: z.object({
    email: z.string().email('Некорректный формат email адреса'),
    password: z.string().min(6, 'Пароль должен содержать не менее 6 символов'),
    last_name: createNameSchema('Фамилия'),
    first_name: createNameSchema('Имя'),
    patronymic: patronymicSchema.optional(),
    phone: phoneSchema.optional(),
    role_id: z.coerce.number().int().positive().optional(),
    organization_id: organizationIdSchema.optional(),
  }),
};

// Схема входа в систему
const loginSchema = {
  body: z.object({
    email: z.string().email('Некорректный формат email адреса'),
    password: z.string().min(1, 'Пароль обязателен для ввода'),
  }),
};

// Схема обновления профиля
const updateProfileSchema = {
  body: z.object({
    last_name: createNameSchema('Фамилия').optional(),
    first_name: createNameSchema('Имя').optional(),
    patronymic: patronymicSchema.optional(),
    phone: phoneSchema.optional(),
    organization_id: organizationIdSchema.optional(),
  }),
};

// Схема смены пароля
const changePasswordSchema = {
  body: z.object({
    current_password: z.string().min(1, 'Текущий пароль обязателен для ввода'),
    new_password: z.string().min(6, 'Новый пароль должен содержать не менее 6 символов')
      .max(100, 'Новый пароль не должен превышать 100 символов'),
  }).refine(data => data.current_password !== data.new_password, {
    message: 'Новый пароль не должен совпадать с текущим',
    path: ['new_password'],
  }),
};

// Схема отправки обращения обратной связи
const feedbackSchema = {
  body: z.object({
    name: z.string({ required_error: 'Укажите ваше имя' })
      .transform(val => (typeof val === 'string' ? val.trim() : ''))
      .refine(val => val.length >= 2 && val.length <= 150, {
        message: 'Имя должно содержать от 2 до 150 символов',
      }),
    email: z.string({ required_error: 'Укажите контактный email или телефон' })
      .transform(val => (typeof val === 'string' ? val.trim() : ''))
      .refine(val => val.length >= 3 && val.length <= 255, {
        message: 'Контактные данные должны содержать от 3 до 255 символов',
      }),
    message: z.string({ required_error: 'Введите текст сообщения' })
      .transform(val => (typeof val === 'string' ? val.trim() : ''))
      .refine(val => val.length >= 5 && val.length <= 2000, {
        message: 'Сообщение должно содержать от 5 до 2000 символов',
      }),
  }),
};

module.exports = {
  validate,
  registerSchema,
  loginSchema,
  updateProfileSchema,
  changePasswordSchema,
  feedbackSchema,
};
