const Database = require('better-sqlite3');
const path = require('path');

class DatabaseManager {
  constructor(dbPath = 'dating_bot.db') {
    this.db = new Database(dbPath);
    this.init();
  }

  init() {
    // Включаем foreign keys для каскадного удаления
    this.db.exec('PRAGMA foreign_keys = ON');

    // Таблица пользователей
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        user_id INTEGER PRIMARY KEY,
        username TEXT,
        name TEXT,
        gender TEXT CHECK(gender IN ('male', 'female')),
        preference TEXT DEFAULT 'all' CHECK(preference IN ('all', 'male', 'female')),
        photo_file_id TEXT,
        video_file_id TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        is_active INTEGER DEFAULT 1,
        average_rating REAL DEFAULT 0,
        total_ratings_received INTEGER DEFAULT 0,
        total_ratings_given INTEGER DEFAULT 0
      )
    `);

    // Миграция: добавляем поле preference если его нет
    try {
      this.db.exec(`ALTER TABLE users ADD COLUMN preference TEXT DEFAULT 'all' CHECK(preference IN ('all', 'male', 'female'))`);
    } catch (e) {
      // Колонка уже существует
    }

    // Таблица оценок
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS ratings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        from_user_id INTEGER NOT NULL,
        to_user_id INTEGER NOT NULL,
        rating INTEGER NOT NULL CHECK(rating >= 1 AND rating <= 10),
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(from_user_id, to_user_id),
        FOREIGN KEY(from_user_id) REFERENCES users(user_id) ON DELETE CASCADE,
        FOREIGN KEY(to_user_id) REFERENCES users(user_id) ON DELETE CASCADE
      )
    `);

    // Таблица жалоб
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS complaints (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        from_user_id INTEGER NOT NULL,
        to_user_id INTEGER NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(from_user_id, to_user_id),
        FOREIGN KEY(from_user_id) REFERENCES users(user_id) ON DELETE CASCADE,
        FOREIGN KEY(to_user_id) REFERENCES users(user_id) ON DELETE CASCADE
      )
    `);

    // Индексы для оптимизации
    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_ratings_from ON ratings(from_user_id);
      CREATE INDEX IF NOT EXISTS idx_ratings_to ON ratings(to_user_id);
      CREATE INDEX IF NOT EXISTS idx_complaints_from ON complaints(from_user_id);
      CREATE INDEX IF NOT EXISTS idx_complaints_to ON complaints(to_user_id);
      CREATE INDEX IF NOT EXISTS idx_users_active ON users(is_active);
      CREATE INDEX IF NOT EXISTS idx_users_gender ON users(gender);
    `);

    // Таблица настроек бота
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT
      )
    `);

    // Таблица модерации
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS moderation (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected')),
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY(user_id) REFERENCES users(user_id) ON DELETE CASCADE
      )
    `);

    // Миграция: добавляем moderation_status в users
    try {
      this.db.exec(`ALTER TABLE users ADD COLUMN moderation_status TEXT DEFAULT 'pending'`);
    } catch (e) {}

    // Миграция: добавляем last_activity для отслеживания активности пользователя
    // Проверяем существование колонки через pragma
    const columns = this.db.prepare("PRAGMA table_info(users)").all();
    const hasLastActivity = columns.some(col => col.name === 'last_activity');

    if (!hasLastActivity) {
      try {
        // SQLite не позволяет DEFAULT CURRENT_TIMESTAMP в ALTER TABLE
        // Добавляем колонку без DEFAULT, затем заполняем значения
        this.db.exec(`ALTER TABLE users ADD COLUMN last_activity DATETIME`);
        // Инициализируем last_activity для существующих пользователей
        this.db.exec(`UPDATE users SET last_activity = created_at WHERE last_activity IS NULL`);
        console.log('Migration: added last_activity column');
      } catch (e) {
        console.error('Migration last_activity failed:', e.message);
      }
    }

    // Индекс для быстрой сортировки по активности
    try {
      this.db.exec(`CREATE INDEX IF NOT EXISTS idx_users_last_activity ON users(last_activity)`);
    } catch (e) {
      // Индекс уже существует
    }

    // Дефолтные настройки
    this.db.prepare(`INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)`).run('channel_link', 'https://t.me/testkanalbotznakomstv');
    this.db.prepare(`INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)`).run('channel_username', 'testkanalbotznakomstv');
  }

  // ==================== Методы для настроек ====================

  getSetting(key) {
    const stmt = this.db.prepare('SELECT value FROM settings WHERE key = ?');
    const result = stmt.get(key);
    return result ? result.value : null;
  }

  setSetting(key, value) {
    const stmt = this.db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
    return stmt.run(key, value);
  }

  // ==================== Методы для модерации ====================

  getPendingModeration() {
    const stmt = this.db.prepare(`
      SELECT u.*, m.id as moderation_id
      FROM users u
      JOIN moderation m ON u.user_id = m.user_id
      WHERE m.status = 'pending'
      ORDER BY m.created_at ASC
      LIMIT 1
    `);
    return stmt.get();
  }

  addToModeration(userId) {
    const stmt = this.db.prepare('INSERT OR IGNORE INTO moderation (user_id, status) VALUES (?, ?)');
    return stmt.run(userId, 'pending');
  }

  approveUser(moderationId) {
    const transaction = this.db.transaction(() => {
      const moderation = this.db.prepare('SELECT user_id FROM moderation WHERE id = ?').get(moderationId);
      if (moderation) {
        this.db.prepare('UPDATE moderation SET status = ? WHERE id = ?').run('approved', moderationId);
        this.db.prepare('UPDATE users SET moderation_status = ? WHERE user_id = ?').run('approved', moderation.user_id);
      }
    });
    return transaction();
  }

  rejectUser(moderationId) {
    const transaction = this.db.transaction(() => {
      const moderation = this.db.prepare('SELECT user_id FROM moderation WHERE id = ?').get(moderationId);
      if (moderation) {
        this.db.prepare('UPDATE moderation SET status = ? WHERE id = ?').run('rejected', moderationId);
        this.db.prepare('UPDATE users SET is_active = 0, moderation_status = ? WHERE user_id = ?').run('rejected', moderation.user_id);
      }
    });
    return transaction();
  }

  getPendingCount() {
    const stmt = this.db.prepare('SELECT COUNT(*) as count FROM moderation WHERE status = ?');
    const result = stmt.get('pending');
    return result ? result.count : 0;
  }

  // ==================== Методы для работы с пользователями ====================

  /**
   * Создать нового пользователя
   */
  createUser(userId, username, name, gender, photoFileId = null, videoFileId = null, preference = 'all') {
    const stmt = this.db.prepare(`
      INSERT INTO users (user_id, username, name, gender, preference, photo_file_id, video_file_id, is_active, last_activity)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1, CURRENT_TIMESTAMP)
      ON CONFLICT(user_id) DO UPDATE SET
        username = excluded.username,
        name = excluded.name,
        gender = excluded.gender,
        preference = excluded.preference,
        photo_file_id = excluded.photo_file_id,
        video_file_id = excluded.video_file_id,
        is_active = 1,
        last_activity = CURRENT_TIMESTAMP
    `);
    return stmt.run(userId, username, name, gender, preference, photoFileId, videoFileId);
  }

  /**
   * Обновить предпочтения пользователя
   */
  updateUserPreference(userId, preference) {
    const stmt = this.db.prepare('UPDATE users SET preference = ? WHERE user_id = ?');
    return stmt.run(preference, userId);
  }

  /**
   * Получить активного пользователя по ID
   */
  getUser(userId) {
    const stmt = this.db.prepare('SELECT * FROM users WHERE user_id = ? AND is_active = 1');
    return stmt.get(userId);
  }

  /**
   * Обновить фото или видео пользователя
   * FIXED: Без string interpolation для предотвращения SQL injection
   */
  updateUserPhoto(userId, fileId, isVideo = false) {
    if (isVideo) {
      const stmt = this.db.prepare('UPDATE users SET video_file_id = ?, photo_file_id = NULL WHERE user_id = ?');
      return stmt.run(fileId, userId);
    } else {
      const stmt = this.db.prepare('UPDATE users SET photo_file_id = ?, video_file_id = NULL WHERE user_id = ?');
      return stmt.run(fileId, userId);
    }
  }

  /**
   * Обновить имя пользователя
   */
  updateUserName(userId, name) {
    const stmt = this.db.prepare('UPDATE users SET name = ? WHERE user_id = ?');
    return stmt.run(name, userId);
  }

  /**
   * Обновить пол пользователя
   */
  updateUserGender(userId, gender) {
    const stmt = this.db.prepare('UPDATE users SET gender = ? WHERE user_id = ?');
    return stmt.run(gender, userId);
  }

  /**
   * Полностью удалить пользователя из базы данных
   * Удаляет: пользователя, его оценки, жалобы, записи модерации
   */
  deleteUser(userId) {
    const transaction = this.db.transaction(() => {
      // Удаляем оценки ОТ этого пользователя
      this.db.prepare('DELETE FROM ratings WHERE from_user_id = ?').run(userId);
      // Удаляем оценки ЭТОМУ пользователю
      this.db.prepare('DELETE FROM ratings WHERE to_user_id = ?').run(userId);
      // Удаляем жалобы ОТ этого пользователя
      this.db.prepare('DELETE FROM complaints WHERE from_user_id = ?').run(userId);
      // Удаляем жалобы НА этого пользователя
      this.db.prepare('DELETE FROM complaints WHERE to_user_id = ?').run(userId);
      // Удаляем записи модерации
      this.db.prepare('DELETE FROM moderation WHERE user_id = ?').run(userId);
      // Удаляем самого пользователя
      this.db.prepare('DELETE FROM users WHERE user_id = ?').run(userId);
    });
    return transaction();
  }

  // ==================== Методы для работы с оценками ====================

  /**
   * Добавить оценку и обновить среднюю оценку получателя
   */
  addRating(fromUserId, toUserId, rating) {
    // Валидация rating
    if (!Number.isInteger(rating) || rating < 1 || rating > 10) {
      throw new Error('Rating must be an integer between 1 and 10');
    }
    if (fromUserId === toUserId) {
      throw new Error('User cannot rate themselves');
    }

    const transaction = this.db.transaction(() => {
      // Добавляем или обновляем оценку
      const stmtInsert = this.db.prepare(`
        INSERT OR REPLACE INTO ratings (from_user_id, to_user_id, rating)
        VALUES (?, ?, ?)
      `);
      stmtInsert.run(fromUserId, toUserId, rating);

      // Обновляем счетчик отданных оценок и last_activity для отправителя
      const stmtUpdateGiven = this.db.prepare(`
        UPDATE users
        SET
          total_ratings_given = (
            SELECT COUNT(*) FROM ratings WHERE from_user_id = ?
          ),
          last_activity = CURRENT_TIMESTAMP
        WHERE user_id = ?
      `);
      stmtUpdateGiven.run(fromUserId, fromUserId);

      // Обновляем среднюю оценку и счетчик полученных оценок для получателя
      const stmtUpdateReceived = this.db.prepare(`
        UPDATE users
        SET
          average_rating = (
            SELECT AVG(rating) FROM ratings WHERE to_user_id = ?
          ),
          total_ratings_received = (
            SELECT COUNT(*) FROM ratings WHERE to_user_id = ?
          )
        WHERE user_id = ?
      `);
      stmtUpdateReceived.run(toUserId, toUserId, toUserId);
    });

    return transaction();
  }

  /**
   * Получить оценку от одного пользователя другому
   */
  getRating(fromUserId, toUserId) {
    const stmt = this.db.prepare(`
      SELECT * FROM ratings WHERE from_user_id = ? AND to_user_id = ?
    `);
    return stmt.get(fromUserId, toUserId);
  }

  /**
   * Удалить все оценки, отданные пользователем
   */
  deleteAllUserRatings(userId) {
    const transaction = this.db.transaction(() => {
      // Получаем всех пользователей, которых оценил данный пользователь
      const stmtGetRated = this.db.prepare(`
        SELECT DISTINCT to_user_id FROM ratings WHERE from_user_id = ?
      `);
      const ratedUsers = stmtGetRated.all(userId);

      // Удаляем все оценки от этого пользователя
      const stmtDelete = this.db.prepare(`
        DELETE FROM ratings WHERE from_user_id = ?
      `);
      stmtDelete.run(userId);

      // Обновляем счетчик отданных оценок для данного пользователя
      const stmtUpdateGiven = this.db.prepare(`
        UPDATE users SET total_ratings_given = 0 WHERE user_id = ?
      `);
      stmtUpdateGiven.run(userId);

      // Обновляем среднюю оценку для всех пользователей, которых оценивал данный пользователь
      const stmtUpdateReceived = this.db.prepare(`
        UPDATE users
        SET
          average_rating = COALESCE((
            SELECT AVG(rating) FROM ratings WHERE to_user_id = ?
          ), 0),
          total_ratings_received = (
            SELECT COUNT(*) FROM ratings WHERE to_user_id = ?
          )
        WHERE user_id = ?
      `);

      for (const { to_user_id } of ratedUsers) {
        stmtUpdateReceived.run(to_user_id, to_user_id, to_user_id);
      }
    });

    return transaction();
  }

  /**
   * Удалить все оценки, полученные пользователем (сбросить свой рейтинг)
   */
  deleteReceivedRatings(userId) {
    const transaction = this.db.transaction(() => {
      // Получаем всех, кто оценивал этого пользователя
      const stmtGetRaters = this.db.prepare(`
        SELECT DISTINCT from_user_id FROM ratings WHERE to_user_id = ?
      `);
      const raters = stmtGetRaters.all(userId);

      // Удаляем все оценки этому пользователю
      const stmtDelete = this.db.prepare(`
        DELETE FROM ratings WHERE to_user_id = ?
      `);
      stmtDelete.run(userId);

      // Сбрасываем рейтинг и счетчик полученных оценок
      const stmtUpdateUser = this.db.prepare(`
        UPDATE users SET average_rating = 0, total_ratings_received = 0 WHERE user_id = ?
      `);
      stmtUpdateUser.run(userId);

      // Обновляем счетчики отданных оценок у тех, кто оценивал
      const stmtUpdateGiven = this.db.prepare(`
        UPDATE users SET total_ratings_given = (
          SELECT COUNT(*) FROM ratings WHERE from_user_id = ?
        ) WHERE user_id = ?
      `);

      for (const { from_user_id } of raters) {
        stmtUpdateGiven.run(from_user_id, from_user_id);
      }
    });

    return transaction();
  }

  /**
   * ДИНАМИЧЕСКИЙ АЛГОРИТМ ПОДБОРА АНКЕТ
   *
   * Принципы:
   * 1. 55% - красивые анкеты (высокий рейтинг) в приоритете
   * 2. 15% - новые анкеты получают буст (freshness)
   * 3. 10% - недооценённые анкеты получают шанс (exposure)
   * 4. 15% - активность пользователя (чем активнее - тем чаще показываем)
   * 5. 5% - персонализация (разный порядок для разных пользователей)
   *
   * Формула: Score = (0.55 × rating) + (0.15 × freshness) + (0.10 × exposure) + (0.15 × activity) + (0.05 × random)
   *
   * ВАЖНО: Новые пользователи (total_ratings_given < 10) получают пониженный приоритет,
   * но НЕ исключаются полностью из выборки (fix chicken-and-egg problem)
   */
  getRandomUser(currentUserId, preference = 'all') {
    // Получаем пол последней оцененной анкеты для чередования М/Ж
    const lastRated = this.db.prepare(`
      SELECT u.gender FROM ratings r
      JOIN users u ON r.to_user_id = u.user_id
      WHERE r.from_user_id = ?
      ORDER BY r.created_at DESC
      LIMIT 1
    `).get(currentUserId);

    const nextGender = lastRated?.gender === 'male' ? 'female' : 'male';

    // Определяем гендер для поиска
    let targetGender = null;
    if (preference === 'all') {
      targetGender = nextGender;
    } else {
      targetGender = preference;
    }

    // Случайный seed для каждого запроса (меняется каждый раз)
    const randomSeed = Math.floor(Math.random() * 100000);

    /**
     * SCORING FORMULA v2 - с activation_bonus и freshness
     * Score = 0.10×rating + 0.15×freshness + 0.55×exposure + 0.15×activity + 0.30×activation_bonus + 0.05×random
     *
     * Сумма = 1.30 (намеренно > 1.0)
     * activation_bonus - ДОПОЛНИТЕЛЬНЫЙ бонус +30% для активных пользователей
     *
     * Exposure (55%): анкеты с меньшим числом оценок показываются ПЕРВЫМИ
     * Activation Bonus (+30%): БОНУС сверху для тех, кто поставил >=10 оценок
     * Activity (15%): недавняя активность в боте (7 дней)
     * Freshness (15%): новые анкеты (до 3 дней) получают буст
     * Rating (10%): буст для высокооценённых
     * Random (5%): минимальный рандом для разнообразия
     */
    const sqlWithGender = `
      SELECT *,
        (
          -- EXPOSURE (55%): меньше оценок = выше приоритет
          0.55 * (1.0 / (1.0 + COALESCE(total_ratings_received, 0) / 5.0)) +

          -- ACTIVATION BONUS (+30%): ДОПОЛНИТЕЛЬНЫЙ бонус тем, кто поставил >=10 оценок
          0.30 * (CASE WHEN COALESCE(total_ratings_given, 0) >= 10 THEN 1.0 ELSE COALESCE(total_ratings_given, 0) / 10.0 END) +

          -- ACTIVITY (15%): активные за последние 7 дней
          0.15 * MAX(0, 1.0 - (julianday('now') - julianday(COALESCE(last_activity, created_at))) / 7.0) +

          -- FRESHNESS (15%): новые анкеты (до 3 дней) получают буст
          0.15 * MAX(0, 1.0 - (julianday('now') - julianday(created_at)) / 3.0) +

          -- RATING (10%): буст для качественных анкет
          0.10 * (COALESCE(average_rating, 5.0) / 10.0) +

          -- RANDOM (5%): минимальный рандом
          0.05 * (ABS((user_id * ? + ? * 1597) % 99991) / 99991.0)
        ) as priority_score
      FROM users
      WHERE user_id != ?
        AND is_active = 1
        AND gender = ?
        AND moderation_status = 'approved'
        AND (photo_file_id IS NOT NULL OR video_file_id IS NOT NULL)
        AND user_id NOT IN (
          SELECT to_user_id FROM ratings WHERE from_user_id = ?
        )
        AND user_id NOT IN (
          SELECT to_user_id FROM complaints WHERE from_user_id = ?
        )
      ORDER BY priority_score DESC
      LIMIT 1
    `;

    const sqlAnyGender = `
      SELECT *,
        (
          0.55 * (1.0 / (1.0 + COALESCE(total_ratings_received, 0) / 5.0)) +
          0.30 * (CASE WHEN COALESCE(total_ratings_given, 0) >= 10 THEN 1.0 ELSE COALESCE(total_ratings_given, 0) / 10.0 END) +
          0.15 * MAX(0, 1.0 - (julianday('now') - julianday(COALESCE(last_activity, created_at))) / 7.0) +
          0.15 * MAX(0, 1.0 - (julianday('now') - julianday(created_at)) / 3.0) +
          0.10 * (COALESCE(average_rating, 5.0) / 10.0) +
          0.05 * (ABS((user_id * ? + ? * 1597) % 99991) / 99991.0)
        ) as priority_score
      FROM users
      WHERE user_id != ?
        AND is_active = 1
        AND moderation_status = 'approved'
        AND (photo_file_id IS NOT NULL OR video_file_id IS NOT NULL)
        AND user_id NOT IN (
          SELECT to_user_id FROM ratings WHERE from_user_id = ?
        )
        AND user_id NOT IN (
          SELECT to_user_id FROM complaints WHERE from_user_id = ?
        )
      ORDER BY priority_score DESC
      LIMIT 1
    `;

    // Сначала ищем с фильтром по полу
    let result = this.db.prepare(sqlWithGender).get(
      currentUserId,  // для персонализации
      randomSeed,     // случайный seed
      currentUserId,  // для WHERE user_id != ?
      targetGender,
      currentUserId,
      currentUserId
    );

    // Если для нужного пола анкет нет - ищем любой пол
    if (!result && preference === 'all') {
      result = this.db.prepare(sqlAnyGender).get(
        currentUserId,
        randomSeed,
        currentUserId,
        currentUserId,
        currentUserId
      );
    }

    return result;
  }

  /**
   * Получить статистику алгоритма подбора (для отладки)
   */
  getMatchingStats() {
    const stats = this.db.prepare(`
      SELECT
        COUNT(*) as total_active,
        AVG(average_rating) as avg_rating,
        AVG(total_ratings_received) as avg_ratings_received,
        MIN(total_ratings_received) as min_ratings,
        MAX(total_ratings_received) as max_ratings,
        COUNT(CASE WHEN total_ratings_received < 5 THEN 1 END) as low_exposure_count,
        COUNT(CASE WHEN average_rating >= 7 THEN 1 END) as high_rated_count,
        COUNT(CASE WHEN total_ratings_given >= 10 THEN 1 END) as activated_count,
        COUNT(CASE WHEN total_ratings_given < 10 THEN 1 END) as not_activated_count
      FROM users
      WHERE is_active = 1
    `).get();
    return stats;
  }

  /**
   * Пометить анкету как просмотренную (пропустить без оценки)
   * Используется при жалобе - чтобы анкета больше не показывалась
   * Добавляет запись в complaints вместо ratings (т.к. rating=0 нарушает CHECK)
   */
  skipProfile(fromUserId, toUserId) {
    // Используем complaints таблицу - анкеты из complaints уже исключаются в getRandomUser
    const stmt = this.db.prepare(`
      INSERT OR IGNORE INTO complaints (from_user_id, to_user_id)
      VALUES (?, ?)
    `);
    return stmt.run(fromUserId, toUserId);
  }

  /**
   * Проверить, активирована ли анкета пользователя (поставил 10+ оценок)
   */
  isProfileActive(userId) {
    const stmt = this.db.prepare(`
      SELECT total_ratings_given >= 10 as is_active FROM users WHERE user_id = ?
    `);
    const result = stmt.get(userId);
    return result ? result.is_active === 1 : false;
  }

  /**
   * Получить количество оценок до активации анкеты
   */
  getRatingsUntilActivation(userId) {
    const stmt = this.db.prepare(`
      SELECT 10 - COALESCE(total_ratings_given, 0) as remaining FROM users WHERE user_id = ?
    `);
    const result = stmt.get(userId);
    if (!result) return 10;
    return Math.max(0, result.remaining);
  }

  /**
   * Проверка антинакрутки - были ли последние N оценок одинаковыми
   * Возвращает true если обнаружена накрутка (все оценки одинаковые)
   */
  checkSuspiciousRatings(userId, count = 5) {
    const stmt = this.db.prepare(`
      SELECT rating FROM ratings
      WHERE from_user_id = ?
      ORDER BY created_at DESC
      LIMIT ?
    `);
    const ratings = stmt.all(userId, count);

    if (ratings.length < count) {
      return false; // Недостаточно оценок для проверки
    }

    // Проверяем, все ли оценки одинаковые
    const firstRating = ratings[0].rating;
    const allSame = ratings.every(r => r.rating === firstRating);

    return allSame;
  }

  /**
   * Получить статистику пользователя
   */
  getUserStats(userId) {
    const stmt = this.db.prepare(`
      SELECT
        average_rating,
        total_ratings_received,
        total_ratings_given
      FROM users
      WHERE user_id = ?
    `);

    const result = stmt.get(userId);

    if (!result) {
      return {
        average_rating: 0,
        total_ratings_received: 0,
        total_ratings_given: 0
      };
    }

    return {
      average_rating: result.average_rating || 0,
      total_ratings_received: result.total_ratings_received || 0,
      total_ratings_given: result.total_ratings_given || 0
    };
  }

  /**
   * Получить количество полученных оценок
   */
  getRatingsReceivedCount(userId) {
    const stmt = this.db.prepare(`
      SELECT total_ratings_received FROM users WHERE user_id = ?
    `);
    const result = stmt.get(userId);
    return result ? result.total_ratings_received : 0;
  }

  /**
   * Получить количество отданных оценок
   */
  getRatingsGivenCount(userId) {
    const stmt = this.db.prepare(`
      SELECT total_ratings_given FROM users WHERE user_id = ?
    `);
    const result = stmt.get(userId);
    return result ? result.total_ratings_given : 0;
  }

  // ==================== Методы для работы с жалобами ====================

  /**
   * Добавить жалобу
   */
  addComplaint(fromUserId, toUserId) {
    const stmt = this.db.prepare(`
      INSERT OR IGNORE INTO complaints (from_user_id, to_user_id)
      VALUES (?, ?)
    `);
    return stmt.run(fromUserId, toUserId);
  }

  /**
   * Получить количество жалоб на пользователя
   */
  getComplaintsCount(userId) {
    const stmt = this.db.prepare(`
      SELECT COUNT(*) as count FROM complaints WHERE to_user_id = ?
    `);
    const result = stmt.get(userId);
    return result ? result.count : 0;
  }

  /**
   * Проверить, пожаловался ли один пользователь на другого
   */
  hasComplaint(fromUserId, toUserId) {
    const stmt = this.db.prepare(`
      SELECT 1 FROM complaints WHERE from_user_id = ? AND to_user_id = ? LIMIT 1
    `);
    return stmt.get(fromUserId, toUserId) !== undefined;
  }

  // ==================== Вспомогательные методы ====================

  /**
   * Закрыть соединение с базой данных
   */
  close() {
    try {
      if (this.db && this.db.open) {
        this.db.close();
      }
    } catch (error) {
      console.error('Error closing database:', error);
    }
  }

  /**
   * Получить общую статистику по базе данных
   */
  getGlobalStats() {
    const totalUsers = this.db.prepare('SELECT COUNT(*) as count FROM users WHERE is_active = 1').get();
    const totalRatings = this.db.prepare('SELECT COUNT(*) as count FROM ratings').get();
    const totalComplaints = this.db.prepare('SELECT COUNT(*) as count FROM complaints').get();
    const maleUsers = this.db.prepare("SELECT COUNT(*) as count FROM users WHERE is_active = 1 AND gender = 'male'").get();
    const femaleUsers = this.db.prepare("SELECT COUNT(*) as count FROM users WHERE is_active = 1 AND gender = 'female'").get();

    return {
      totalUsers: totalUsers.count,
      totalRatings: totalRatings.count,
      totalComplaints: totalComplaints.count,
      maleUsers: maleUsers.count,
      femaleUsers: femaleUsers.count
    };
  }
}

module.exports = DatabaseManager;
