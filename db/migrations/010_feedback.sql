-- ==============================================================================
-- Миграция 010: Таблица обращений обратной связи с главной страницы (feedback)
-- ==============================================================================

CREATE TABLE IF NOT EXISTS feedback (
    id SERIAL PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    email VARCHAR(255) NOT NULL,
    message TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE feedback IS 'Обращения пользователей через форму обратной связи на главной странице';
COMMENT ON COLUMN feedback.id IS 'Уникальный идентификатор обращения';
COMMENT ON COLUMN feedback.name IS 'Имя отправителя';
COMMENT ON COLUMN feedback.email IS 'Контактный адрес электронной почты или телефон';
COMMENT ON COLUMN feedback.message IS 'Текст обращения';
COMMENT ON COLUMN feedback.created_at IS 'Дата и время отправки обращения';

CREATE INDEX IF NOT EXISTS idx_feedback_created_at ON feedback(created_at DESC);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sport_booking_user') THEN
        GRANT ALL PRIVILEGES ON TABLE feedback TO sport_booking_user;
        GRANT ALL PRIVILEGES ON SEQUENCE feedback_id_seq TO sport_booking_user;
        ALTER TABLE feedback OWNER TO sport_booking_user;
    END IF;
END $$;
