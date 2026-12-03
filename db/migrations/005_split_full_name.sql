-- ==============================================================================
-- Миграция 005: Разделение ФИО пользователя на отдельные поля (1НФ)
-- Добавление last_name, first_name, patronymic и удаление full_name
-- ==============================================================================

-- 1. Добавление новых колонок
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS last_name VARCHAR(100),
  ADD COLUMN IF NOT EXISTS first_name VARCHAR(100),
  ADD COLUMN IF NOT EXISTS patronymic VARCHAR(100);

COMMENT ON COLUMN users.last_name IS 'Фамилия пользователя';
COMMENT ON COLUMN users.first_name IS 'Имя пользователя';
COMMENT ON COLUMN users.patronymic IS 'Отчество пользователя (при наличии)';

-- 2. Перенос данных из full_name
DO $$
DECLARE
    u RECORD;
    cleaned_name TEXT;
    parts TEXT[];
    parts_count INT;
    v_last_name VARCHAR(100);
    v_first_name VARCHAR(100);
    v_patronymic VARCHAR(100);
BEGIN
    FOR u IN SELECT id, full_name FROM users LOOP
        -- Удаление начальных/конечных пробелов и сжатие повторяющихся пробелов
        cleaned_name := regexp_replace(trim(COALESCE(u.full_name, '')), '\s+', ' ', 'g');
        parts := string_to_array(cleaned_name, ' ');
        parts_count := COALESCE(array_length(parts, 1), 0);

        IF parts_count = 0 OR cleaned_name = '' THEN
            v_last_name := '—';
            v_first_name := '—';
            v_patronymic := NULL;
            RAISE NOTICE 'Пользователь id=% имеет пустое ФИО', u.id;
        ELSIF parts_count = 1 THEN
            v_last_name := substring(parts[1] from 1 for 100);
            v_first_name := '—';
            v_patronymic := NULL;
            RAISE NOTICE 'ВНИМАНИЕ: У пользователя id=% в ФИО всего одно слово: "%". Имя заменено на "—".', u.id, u.full_name;
        ELSE
            v_last_name := substring(parts[1] from 1 for 100);
            v_first_name := substring(parts[2] from 1 for 100);
            IF parts_count > 2 THEN
                v_patronymic := substring(array_to_string(parts[3:parts_count], ' ') from 1 for 100);
            ELSE
                v_patronymic := NULL;
            END IF;
        END IF;

        UPDATE users
        SET last_name = v_last_name,
            first_name = v_first_name,
            patronymic = v_patronymic
        WHERE id = u.id;
    END LOOP;
END $$;

-- 3. Установка ограничений NOT NULL после заполнения данных
ALTER TABLE users
  ALTER COLUMN last_name SET NOT NULL,
  ALTER COLUMN first_name SET NOT NULL;

-- 4. Удаление старой составной колонки full_name
ALTER TABLE users DROP COLUMN IF EXISTS full_name;
