-- Миграция 008: Таблица журнала действий администраторов (audit_logs)
CREATE TABLE IF NOT EXISTS audit_logs (
    id SERIAL PRIMARY KEY,
    actor_user_id INT REFERENCES users(id) ON DELETE SET NULL,
    actor_email VARCHAR(255),
    action VARCHAR(100) NOT NULL,
    entity_type VARCHAR(50) NOT NULL,
    entity_id INT,
    details TEXT,
    ip_address VARCHAR(64),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sport_booking_user') THEN
        GRANT ALL PRIVILEGES ON TABLE audit_logs TO sport_booking_user;
        GRANT ALL PRIVILEGES ON SEQUENCE audit_logs_id_seq TO sport_booking_user;
        ALTER TABLE audit_logs OWNER TO sport_booking_user;
    END IF;
END $$;
