-- ==============================================================================
-- Миграция 009: Привязка управляющих (venue_manager) к конкретным площадкам
-- ==============================================================================

CREATE TABLE IF NOT EXISTS venue_managers (
    user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    venue_id INT NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, venue_id)
);

COMMENT ON TABLE venue_managers IS 'Связь управляющих спортивными объектами с закрепленными площадками';
COMMENT ON COLUMN venue_managers.user_id IS 'Идентификатор пользователя с ролью venue_manager';
COMMENT ON COLUMN venue_managers.venue_id IS 'Идентификатор закрепленной спортивной площадки';

CREATE INDEX IF NOT EXISTS idx_venue_managers_venue_id ON venue_managers(venue_id);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sport_booking_user') THEN
        GRANT ALL PRIVILEGES ON TABLE venue_managers TO sport_booking_user;
        ALTER TABLE venue_managers OWNER TO sport_booking_user;
    END IF;
END $$;
