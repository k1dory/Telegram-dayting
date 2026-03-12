/**
 * ПРИМЕРЫ ИСПОЛЬЗОВАНИЯ ОПТИМИЗИРОВАННОЙ ВЕРСИИ database.js
 *
 * Демонстрирует новые возможности и лучшие практики
 */

const DatabaseManager = require('./database_optimized.js');
const cron = require('node-cron'); // npm install node-cron

// ==================== 1. ИНИЦИАЛИЗАЦИЯ С МОНИТОРИНГОМ ====================

class BotDatabase {
  constructor(dbPath = 'dating_bot.db') {
    this.db = new DatabaseManager(dbPath);
    this.setupMonitoring();
    this.setupPeriodicTasks();
  }

  /**
   * Настройка мониторинга производительности
   */
  setupMonitoring() {
    console.log('[DB] Инициализация мониторинга производительности...');

    // Проверка метрик каждый час
    setInterval(() => {
      const metrics = this.db.getPerformanceMetrics();

      console.log('[METRICS]', {
        dbSize: `${metrics.dbSizeMB} MB`,
        users: metrics.userCount,
        ratings: metrics.ratingCount,
        complaints: metrics.complaintCount,
        timestamp: metrics.timestamp
      });

      // Предупреждения
      if (parseFloat(metrics.dbSizeMB) > 500) {
        console.warn('[WARNING] База данных превысила 500MB. Рекомендуется оптимизация.');
      }

      if (metrics.ratingCount > 1000000) {
        console.warn('[WARNING] Более 1M оценок. Рассмотрите архивацию старых данных.');
      }
    }, 3600000); // каждый час
  }

  /**
   * Настройка периодических задач
   */
  setupPeriodicTasks() {
    console.log('[DB] Настройка периодических задач...');

    // 1. Обновление user scores каждый час
    cron.schedule('0 * * * *', () => {
      console.log('[CRON] Обновление user scores...');
      const startTime = Date.now();

      this.db.updateAllUserScores();

      const duration = Date.now() - startTime;
      console.log(`[CRON] User scores обновлены за ${duration}ms`);
    });

    // 2. Легкая оптимизация каждый день в 3:00
    cron.schedule('0 3 * * *', () => {
      console.log('[CRON] Запуск ежедневной оптимизации...');
      const result = this.db.optimizeDatabase();
      console.log(`[CRON] Оптимизация завершена:`, result);
    });

    // 3. Полная оптимизация раз в неделю (воскресенье в 4:00)
    cron.schedule('0 4 * * 0', () => {
      console.log('[CRON] Запуск еженедельной полной оптимизации...');
      const result = this.db.fullOptimize();
      console.log(`[CRON] Полная оптимизация завершена:`, result);
    });

    // 4. Статистика алгоритма подбора каждый день в полночь
    cron.schedule('0 0 * * *', () => {
      console.log('[CRON] Сбор статистики алгоритма подбора...');
      const stats = this.db.getMatchingStats();

      console.log('[STATS] Алгоритм подбора:', {
        totalActive: stats.total_active,
        avgRating: stats.avg_rating?.toFixed(2),
        avgRatingsReceived: stats.avg_ratings_received?.toFixed(2),
        highRatedCount: stats.high_rated_count,
        lowExposureCount: stats.low_exposure_count
      });

      // Предупреждения об аномалиях
      if (stats.low_exposure_count > stats.total_active * 0.3) {
        console.warn('[WARNING] Более 30% анкет имеют мало оценок. Алгоритм может работать неоптимально.');
      }
    });

    console.log('[DB] Периодические задачи настроены');
  }

  /**
   * Получить все методы БД (proxy)
   */
  get database() {
    return this.db;
  }

  /**
   * Безопасное закрытие с финальной оптимизацией
   */
  close() {
    console.log('[DB] Закрытие базы данных...');

    try {
      // Финальная оптимизация перед закрытием
      this.db.optimizeDatabase();
      this.db.close();
      console.log('[DB] База данных закрыта успешно');
    } catch (error) {
      console.error('[DB] Ошибка при закрытии:', error);
    }
  }
}

// ==================== 2. ПРИМЕРЫ ИСПОЛЬЗОВАНИЯ ====================

/**
 * Пример 1: Базовое использование (как раньше)
 */
function exampleBasicUsage() {
  const botDb = new BotDatabase();
  const db = botDb.database;

  // Все старые методы работают точно так же
  const user = db.getUser(123456);
  console.log('User:', user);

  const stats = db.getUserStats(123456);
  console.log('Stats:', stats);

  const randomUser = db.getRandomUser(123456, 'all');
  console.log('Random user:', randomUser);

  // ... и так далее
}

/**
 * Пример 2: Использование новых методов
 */
function exampleNewFeatures() {
  const botDb = new BotDatabase();
  const db = botDb.database;

  // 1. Обновление scores после изменения данных пользователя
  const userId = 123456;

  db.updateUserName(userId, 'New Name');
  db.updateUserScores(userId); // <-- НОВОЕ! Обновляем scores

  // 2. Массовое обновление scores (например, после импорта данных)
  db.updateAllUserScores();

  // 3. Получение метрик производительности
  const metrics = db.getPerformanceMetrics();
  console.log('Performance metrics:', metrics);

  // 4. Статистика индексов
  const indexes = db.getIndexStats();
  console.log('Database indexes:', indexes);

  // 5. Ручная оптимизация
  db.optimizeDatabase();
}

/**
 * Пример 3: Обработка высокой нагрузки
 */
function exampleHighLoad() {
  const botDb = new BotDatabase();
  const db = botDb.database;

  // Batch операции для минимизации lock contention
  const ratingsToAdd = [
    { from: 100, to: 200, rating: 8 },
    { from: 100, to: 201, rating: 9 },
    { from: 100, to: 202, rating: 7 },
    // ... еще 100+ оценок
  ];

  console.time('Batch ratings');

  // Группируем операции в одну транзакцию для максимальной скорости
  const batchInsert = db.db.transaction((ratings) => {
    for (const r of ratings) {
      try {
        db.addRating(r.from, r.to, r.rating);
      } catch (e) {
        // Игнорируем дубликаты
      }
    }
  });

  batchInsert(ratingsToAdd);

  console.timeEnd('Batch ratings');

  // Обновляем scores только после всех операций
  db.updateUserScores(100);
}

/**
 * Пример 4: Мониторинг медленных запросов
 */
function exampleSlowQueryMonitoring() {
  const botDb = new BotDatabase();
  const db = botDb.database;

  // Оптимизированная версия автоматически логирует медленные запросы
  // Но можно добавить собственный мониторинг

  const slowQueries = [];

  // Wrapper для любого метода БД
  const monitorQuery = (methodName, method, ...args) => {
    const startTime = Date.now();
    const result = method(...args);
    const duration = Date.now() - startTime;

    if (duration > 50) { // Порог 50ms
      slowQueries.push({
        method: methodName,
        duration,
        timestamp: new Date().toISOString()
      });

      console.warn(`[SLOW QUERY] ${methodName}: ${duration}ms`);
    }

    return result;
  };

  // Использование
  const user = monitorQuery('getRandomUser', db.getRandomUser.bind(db), 123456, 'all');

  // Отчет по медленным запросам
  if (slowQueries.length > 0) {
    console.log('[REPORT] Медленные запросы:', slowQueries);
  }
}

/**
 * Пример 5: A/B тестирование алгоритма подбора
 */
function exampleABTesting() {
  const botDb = new BotDatabase();
  const db = botDb.database;

  // Сравнение производительности до и после оптимизации
  const userId = 123456;
  const iterations = 100;

  console.log('A/B тест: getRandomUser()');

  const times = [];

  for (let i = 0; i < iterations; i++) {
    const startTime = Date.now();
    db.getRandomUser(userId, 'all');
    const duration = Date.now() - startTime;
    times.push(duration);
  }

  const avgTime = times.reduce((a, b) => a + b, 0) / times.length;
  const minTime = Math.min(...times);
  const maxTime = Math.max(...times);
  const p95Time = times.sort((a, b) => a - b)[Math.floor(times.length * 0.95)];

  console.log('Результаты:');
  console.log(`  Среднее: ${avgTime.toFixed(2)}ms`);
  console.log(`  Минимум: ${minTime}ms`);
  console.log(`  Максимум: ${maxTime}ms`);
  console.log(`  P95: ${p95Time}ms`);
}

/**
 * Пример 6: Graceful shutdown с финальной оптимизацией
 */
function exampleGracefulShutdown() {
  const botDb = new BotDatabase();

  // Обработка сигналов завершения
  const shutdown = async (signal) => {
    console.log(`\n[${signal}] Получен сигнал завершения...`);

    // 1. Остановка приема новых запросов
    console.log('[SHUTDOWN] Остановка приема новых запросов...');

    // 2. Ожидание завершения текущих операций
    console.log('[SHUTDOWN] Ожидание завершения текущих операций...');
    await new Promise(resolve => setTimeout(resolve, 2000));

    // 3. Финальная оптимизация БД
    console.log('[SHUTDOWN] Финальная оптимизация базы данных...');
    botDb.database.optimizeDatabase();

    // 4. Закрытие соединения
    console.log('[SHUTDOWN] Закрытие соединения с БД...');
    botDb.close();

    console.log('[SHUTDOWN] Завершение работы');
    process.exit(0);
  };

  // Обработка различных сигналов
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('uncaughtException', (error) => {
    console.error('[ERROR] Uncaught Exception:', error);
    shutdown('UNCAUGHT_EXCEPTION');
  });
}

/**
 * Пример 7: Экспорт метрик для Prometheus/Grafana
 */
function exampleMetricsExport() {
  const botDb = new BotDatabase();
  const db = botDb.database;

  // Функция для экспорта метрик в формате Prometheus
  const exportMetrics = () => {
    const metrics = db.getPerformanceMetrics();
    const globalStats = db.getGlobalStats();
    const matchingStats = db.getMatchingStats();

    // Формат Prometheus
    const prometheusMetrics = `
# HELP dating_bot_db_size_mb Database size in megabytes
# TYPE dating_bot_db_size_mb gauge
dating_bot_db_size_mb ${metrics.dbSizeMB}

# HELP dating_bot_users_total Total number of active users
# TYPE dating_bot_users_total gauge
dating_bot_users_total ${metrics.userCount}

# HELP dating_bot_ratings_total Total number of ratings
# TYPE dating_bot_ratings_total gauge
dating_bot_ratings_total ${metrics.ratingCount}

# HELP dating_bot_complaints_total Total number of complaints
# TYPE dating_bot_complaints_total gauge
dating_bot_complaints_total ${metrics.complaintCount}

# HELP dating_bot_average_rating Average user rating
# TYPE dating_bot_average_rating gauge
dating_bot_average_rating ${matchingStats.avg_rating || 0}

# HELP dating_bot_users_male Male users count
# TYPE dating_bot_users_male gauge
dating_bot_users_male ${globalStats.maleUsers}

# HELP dating_bot_users_female Female users count
# TYPE dating_bot_users_female gauge
dating_bot_users_female ${globalStats.femaleUsers}
    `.trim();

    return prometheusMetrics;
  };

  // Экспорт метрик каждые 30 секунд
  setInterval(() => {
    const metrics = exportMetrics();
    console.log('[METRICS]', metrics);

    // Можно отправлять в Prometheus pushgateway или экспортировать через HTTP endpoint
    // fetch('http://pushgateway:9091/metrics/job/dating_bot', {
    //   method: 'POST',
    //   body: metrics
    // });
  }, 30000);
}

/**
 * Пример 8: Интеграция с логированием (Winston)
 */
function exampleLogging() {
  const winston = require('winston');

  const logger = winston.createLogger({
    level: 'info',
    format: winston.format.combine(
      winston.format.timestamp(),
      winston.format.json()
    ),
    transports: [
      new winston.transports.File({ filename: 'error.log', level: 'error' }),
      new winston.transports.File({ filename: 'combined.log' })
    ]
  });

  const botDb = new BotDatabase();
  const db = botDb.database;

  // Wrapper для логирования всех операций БД
  const loggedDb = new Proxy(db, {
    get(target, prop) {
      const original = target[prop];

      if (typeof original === 'function') {
        return function(...args) {
          const startTime = Date.now();

          try {
            const result = original.apply(target, args);
            const duration = Date.now() - startTime;

            if (duration > 100) {
              logger.warn({
                type: 'slow_query',
                method: prop,
                duration,
                args: JSON.stringify(args).substring(0, 100) // Первые 100 символов
              });
            }

            return result;
          } catch (error) {
            const duration = Date.now() - startTime;

            logger.error({
              type: 'query_error',
              method: prop,
              duration,
              error: error.message,
              args: JSON.stringify(args).substring(0, 100)
            });

            throw error;
          }
        };
      }

      return original;
    }
  });

  // Использование
  const user = loggedDb.getRandomUser(123456, 'all');
}

/**
 * Пример 9: Health check endpoint для мониторинга
 */
function exampleHealthCheck() {
  const express = require('express');
  const app = express();

  const botDb = new BotDatabase();
  const db = botDb.database;

  // Health check endpoint
  app.get('/health', (req, res) => {
    try {
      // Проверяем доступность БД
      const metrics = db.getPerformanceMetrics();

      // Проверяем критичные метрики
      const isHealthy =
        parseFloat(metrics.dbSizeMB) < 1000 && // БД не больше 1GB
        metrics.userCount > 0; // Есть пользователи

      if (isHealthy) {
        res.status(200).json({
          status: 'healthy',
          metrics,
          timestamp: new Date().toISOString()
        });
      } else {
        res.status(503).json({
          status: 'unhealthy',
          metrics,
          timestamp: new Date().toISOString()
        });
      }
    } catch (error) {
      res.status(503).json({
        status: 'error',
        error: error.message,
        timestamp: new Date().toISOString()
      });
    }
  });

  // Metrics endpoint
  app.get('/metrics', (req, res) => {
    const metrics = db.getPerformanceMetrics();
    const globalStats = db.getGlobalStats();
    const matchingStats = db.getMatchingStats();

    res.json({
      performance: metrics,
      global: globalStats,
      matching: matchingStats,
      timestamp: new Date().toISOString()
    });
  });

  app.listen(3000, () => {
    console.log('[HEALTH] Health check server listening on port 3000');
  });
}

/**
 * Пример 10: Полная интеграция в Telegram бота
 */
function exampleFullIntegration() {
  const { Telegraf } = require('telegraf');

  const bot = new Telegraf(process.env.BOT_TOKEN);
  const botDb = new BotDatabase();
  const db = botDb.database;

  // Middleware для обновления last_activity
  bot.use(async (ctx, next) => {
    if (ctx.from) {
      // Обновляем last_activity при любом взаимодействии
      const user = db.getUser(ctx.from.id);
      if (user) {
        db.updateUserScores(ctx.from.id);
      }
    }
    return next();
  });

  // Команда для показа статистики
  bot.command('stats', (ctx) => {
    const userId = ctx.from.id;
    const stats = db.getUserStats(userId);
    const metrics = db.getPerformanceMetrics();

    ctx.reply(`
📊 Ваша статистика:
Средняя оценка: ${stats.average_rating.toFixed(2)}/10
Получено оценок: ${stats.total_ratings_received}
Отдано оценок: ${stats.total_ratings_given}

🗄️ База данных:
Размер: ${metrics.dbSizeMB} MB
Пользователей: ${metrics.userCount}
Оценок: ${metrics.ratingCount}
    `);
  });

  // Админ команда для оптимизации
  bot.command('optimize', (ctx) => {
    const adminIds = [123456789]; // Ваш admin ID

    if (!adminIds.includes(ctx.from.id)) {
      return ctx.reply('⛔ Нет доступа');
    }

    ctx.reply('🔄 Запуск оптимизации...');

    const result = db.optimizeDatabase();

    ctx.reply(`✅ Оптимизация завершена за ${result.duration}ms`);
  });

  // Graceful shutdown
  process.once('SIGINT', () => bot.stop('SIGINT'));
  process.once('SIGTERM', () => bot.stop('SIGTERM'));

  bot.launch();
  console.log('[BOT] Запущен с оптимизированной БД');
}

// ==================== ЭКСПОРТ ====================

module.exports = {
  BotDatabase,
  exampleBasicUsage,
  exampleNewFeatures,
  exampleHighLoad,
  exampleSlowQueryMonitoring,
  exampleABTesting,
  exampleGracefulShutdown,
  exampleMetricsExport,
  exampleLogging,
  exampleHealthCheck,
  exampleFullIntegration
};

// ==================== ЗАПУСК ПРИМЕРА ====================

if (require.main === module) {
  console.log(`
╔═══════════════════════════════════════════════════════╗
║  ПРИМЕРЫ ИСПОЛЬЗОВАНИЯ ОПТИМИЗИРОВАННОЙ БД           ║
╚═══════════════════════════════════════════════════════╝
  `);

  // Раскомментируйте нужный пример:

  // exampleBasicUsage();
  // exampleNewFeatures();
  // exampleHighLoad();
  // exampleSlowQueryMonitoring();
  // exampleABTesting();
  // exampleGracefulShutdown();
  // exampleMetricsExport();
  // exampleLogging();
  // exampleHealthCheck();
  // exampleFullIntegration();

  console.log('\nДля запуска примера раскомментируйте нужную функцию в конце файла.');
}
