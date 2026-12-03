/**
 * Маршруты авторизации и профиля пользователя.
 */
const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const {
  validate,
  registerSchema,
  loginSchema,
  updateProfileSchema,
  changePasswordSchema,
} = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');

router.post('/register', validate(registerSchema), authController.register);
router.post('/login', validate(loginSchema), authController.login);
router.get('/me', authenticate, authController.getMe);
router.get('/dictionaries', authController.getDictionaries);

// Редактирование профиля и смена пароля (доступны любому аутентифицированному пользователю)
router.patch('/profile', authenticate, validate(updateProfileSchema), authController.updateProfile);
router.patch('/password', authenticate, validate(changePasswordSchema), authController.changePassword);

module.exports = router;
