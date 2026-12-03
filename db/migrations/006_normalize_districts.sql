-- ==============================================================================
-- Миграция 006: Нормализация схемы данных до 3НФ: вынесение районов и берегов
-- Создание таблицы districts и замена (bank, district) на district_id
-- ==============================================================================

-- 1. Создание справочника районов с указанием берега
CREATE TABLE IF NOT EXISTS districts (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE,
    bank VARCHAR(10) NOT NULL CHECK (bank IN ('left', 'right'))
);

COMMENT ON TABLE districts IS 'Справочник административных районов и берегов расположения (3НФ)';
COMMENT ON COLUMN districts.id IS 'Уникальный идентификатор района';
COMMENT ON COLUMN districts.name IS 'Название административного района';
COMMENT ON COLUMN districts.bank IS 'Берег расположения района: left (левый) или right (правый)';

-- 2. Заполнение справочника districts существующими данными
INSERT INTO districts (name, bank)
SELECT DISTINCT district, bank
FROM (
    SELECT district, bank FROM organizations WHERE district IS NOT NULL
    UNION
    SELECT district, bank FROM venues WHERE district IS NOT NULL
) AS raw_d
WHERE district IS NOT NULL
ON CONFLICT (name) DO UPDATE SET bank = EXCLUDED.bank;

-- Дополнительно гарантируем наличие Первомайского района (правый берег)
INSERT INTO districts (name, bank)
VALUES ('Первомайский', 'right')
ON CONFLICT (name) DO NOTHING;

-- 3. Добавление внешнего ключа district_id в таблицы organizations и venues
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS district_id INT REFERENCES districts(id) ON DELETE RESTRICT;
ALTER TABLE venues ADD COLUMN IF NOT EXISTS district_id INT REFERENCES districts(id) ON DELETE RESTRICT;

COMMENT ON COLUMN organizations.district_id IS 'Идентификатор административного района учреждения';
COMMENT ON COLUMN venues.district_id IS 'Идентификатор административного района спортивной площадки';

-- 4. Перенос данных по совпадению наименования района
UPDATE organizations o
SET district_id = d.id
FROM districts d
WHERE o.district = d.name;

UPDATE venues v
SET district_id = d.id
FROM districts d
WHERE v.district = d.name;

-- 5. Установка ограничения NOT NULL для целостности схемы
ALTER TABLE organizations ALTER COLUMN district_id SET NOT NULL;
ALTER TABLE venues ALTER COLUMN district_id SET NOT NULL;

-- 6. Удаление старых индексов по колонкам district и bank
DROP INDEX IF EXISTS idx_venues_bank;
DROP INDEX IF EXISTS idx_venues_district;
DROP INDEX IF EXISTS idx_organizations_bank;
DROP INDEX IF EXISTS idx_organizations_district;

-- 7. Удаление избыточных колонок bank и district (устранение транзитивной зависимости)
ALTER TABLE organizations DROP COLUMN IF EXISTS bank;
ALTER TABLE organizations DROP COLUMN IF EXISTS district;
ALTER TABLE venues DROP COLUMN IF EXISTS bank;
ALTER TABLE venues DROP COLUMN IF EXISTS district;

-- 8. Создание индексов по внешнему ключу district_id и фильтру по берегу
CREATE INDEX IF NOT EXISTS idx_organizations_district_id ON organizations(district_id);
CREATE INDEX IF NOT EXISTS idx_venues_district_id ON venues(district_id);
CREATE INDEX IF NOT EXISTS idx_districts_bank ON districts(bank);

-- 9. Выдача прав доступа и передача владения объектами
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sport_booking_user') THEN
        GRANT ALL PRIVILEGES ON TABLE districts TO sport_booking_user;
        GRANT ALL PRIVILEGES ON SEQUENCE districts_id_seq TO sport_booking_user;
        ALTER TABLE districts OWNER TO sport_booking_user;
    END IF;
END $$;
