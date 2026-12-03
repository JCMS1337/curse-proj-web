-- ==============================================================================
-- Миграция 007: Нормализация схемы данных до 3НФ: вынесение справочника лицензий
-- Создание таблицы licenses и замена (license, license_url) на license_id в venue_photos
-- ==============================================================================

-- 1. Создание таблицы справочника лицензий
CREATE TABLE IF NOT EXISTS licenses (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE,
    url TEXT
);

COMMENT ON TABLE licenses IS 'Справочник свободных лицензий мультимедиа-контента (3НФ)';
COMMENT ON COLUMN licenses.id IS 'Уникальный идентификатор лицензии';
COMMENT ON COLUMN licenses.name IS 'Краткое наименование лицензии (CC BY 4.0, CC0 и т.д.)';
COMMENT ON COLUMN licenses.url IS 'Официальный URL-адрес текста лицензии';

-- 2. Предварительное наполнение эталонными лицензиями
INSERT INTO licenses (name, url) VALUES
('CC BY 1.0', 'https://creativecommons.org/licenses/by/1.0'),
('CC BY 2.0', 'https://creativecommons.org/licenses/by/2.0'),
('CC BY 3.0', 'https://creativecommons.org/licenses/by/3.0'),
('CC BY-SA 2.0', 'https://creativecommons.org/licenses/by-sa/2.0'),
('CC BY-SA 3.0', 'https://creativecommons.org/licenses/by-sa/3.0'),
('CC BY-SA 4.0', 'https://creativecommons.org/licenses/by-sa/4.0'),
('CC0', 'http://creativecommons.org/publicdomain/zero/1.0/deed.en'),
('Внутренний ресурс системы', NULL),
('Собственное фото объекта', NULL)
ON CONFLICT (name) DO NOTHING;

-- 3. Добавление любых других уникальных лицензий, уже присутствующих в venue_photos
INSERT INTO licenses (name, url)
SELECT DISTINCT license, MIN(license_url)
FROM venue_photos
WHERE license IS NOT NULL
GROUP BY license
ON CONFLICT (name) DO NOTHING;

-- 4. Добавление внешнего ключа license_id в таблицу venue_photos (допускает NULL)
ALTER TABLE venue_photos
  ADD COLUMN IF NOT EXISTS license_id INT REFERENCES licenses(id) ON DELETE SET NULL;

COMMENT ON COLUMN venue_photos.license_id IS 'Внешний ключ на справочник лицензий (licenses.id)';

-- 5. Перенос внешних ключей по названию лицензии
UPDATE venue_photos vp
SET license_id = l.id
FROM licenses l
WHERE vp.license = l.name;

-- 6. Удаление избыточных колонок license и license_url
ALTER TABLE venue_photos DROP COLUMN IF EXISTS license;
ALTER TABLE venue_photos DROP COLUMN IF EXISTS license_url;

-- 7. Создание индекса для ускорения выборок по лицензии
CREATE INDEX IF NOT EXISTS idx_venue_photos_license_id ON venue_photos(license_id);

-- 8. Выдача прав доступа и передача владения объектами
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sport_booking_user') THEN
        GRANT ALL PRIVILEGES ON TABLE licenses TO sport_booking_user;
        GRANT ALL PRIVILEGES ON SEQUENCE licenses_id_seq TO sport_booking_user;
        ALTER TABLE licenses OWNER TO sport_booking_user;
    END IF;
END $$;
