const DatabaseManager = require('./database.js');
const DatabaseManagerOptimized = require('./database_optimized.js');
const fs = require('fs');

/**
 * Скрипт для сравнения производительности оригинального и оптимизированного database.js
 *
 * Тестирует:
 * 1. getRandomUser() - критичный запрос
 * 2. addRating() - частая операция
 * 3. deleteAllUserRatings() - проблема N+1
 * 4. Общие метрики
 */

class PerformanceTester {
  constructor() {
    this.results = {
      original: {},
      optimized: {},
      improvement: {}
    };
  }

  /**
   * Создать тестовую базу с заданным количеством пользователей
   */
  createTestData(db, userCount = 1000) {
    console.log(`\nСоздание ${userCount} тестовых пользователей...`);

    const startTime = Date.now();

    // Создаем пользователей
    for (let i = 1; i <= userCount; i++) {
      const gender = i % 2 === 0 ? 'male' : 'female';
      const preference = i % 3 === 0 ? 'male' : i % 3 === 1 ? 'female' : 'all';

      db.createUser(
        1000000 + i, // user_id
        `user${i}`,  // username
        `Test User ${i}`, // name
        gender,
        preference,
        `photo_${i}`, // photo_file_id
        null          // video_file_id
      );

      // Добавляем 10+ оценок для активации анкеты
      for (let j = 1; j <= 15; j++) {
        const toUserId = 1000000 + ((i + j) % userCount) + 1;
        if (toUserId !== 1000000 + i) {
          try {
            db.addRating(1000000 + i, toUserId, Math.floor(Math.random() * 10) + 1);
          } catch (e) {
            // Игнорируем дубликаты
          }
        }
      }

      if (i % 100 === 0) {
        console.log(`  Создано ${i}/${userCount} пользователей...`);
      }
    }

    const duration = Date.now() - startTime;
    console.log(`Создание данных завершено за ${duration}ms (${(duration / userCount).toFixed(2)}ms на пользователя)`);

    return duration;
  }

  /**
   * Тест getRandomUser() - самый критичный запрос
   */
  testGetRandomUser(db, testUserId, iterations = 100) {
    console.log(`\nТест getRandomUser() (${iterations} итераций)...`);

    const times = [];

    for (let i = 0; i < iterations; i++) {
      const preference = i % 3 === 0 ? 'male' : i % 3 === 1 ? 'female' : 'all';

      const startTime = Date.now();
      const user = db.getRandomUser(testUserId, preference);
      const duration = Date.now() - startTime;

      times.push(duration);
    }

    const avgTime = times.reduce((a, b) => a + b, 0) / times.length;
    const minTime = Math.min(...times);
    const maxTime = Math.max(...times);
    const medianTime = times.sort((a, b) => a - b)[Math.floor(times.length / 2)];

    console.log(`  Среднее: ${avgTime.toFixed(2)}ms`);
    console.log(`  Минимум: ${minTime}ms`);
    console.log(`  Максимум: ${maxTime}ms`);
    console.log(`  Медиана: ${medianTime}ms`);

    return {
      avg: avgTime,
      min: minTime,
      max: maxTime,
      median: medianTime,
      times: times
    };
  }

  /**
   * Тест addRating() - частая операция
   */
  testAddRating(db, fromUserId, iterations = 100) {
    console.log(`\nТест addRating() (${iterations} итераций)...`);

    const times = [];

    for (let i = 0; i < iterations; i++) {
      const toUserId = 1000000 + Math.floor(Math.random() * 500) + 500;
      const rating = Math.floor(Math.random() * 10) + 1;

      const startTime = Date.now();
      try {
        db.addRating(fromUserId, toUserId, rating);
      } catch (e) {
        // Игнорируем дубликаты
      }
      const duration = Date.now() - startTime;

      times.push(duration);
    }

    const avgTime = times.reduce((a, b) => a + b, 0) / times.length;
    const minTime = Math.min(...times);
    const maxTime = Math.max(...times);
    const medianTime = times.sort((a, b) => a - b)[Math.floor(times.length / 2)];

    console.log(`  Среднее: ${avgTime.toFixed(2)}ms`);
    console.log(`  Минимум: ${minTime}ms`);
    console.log(`  Максимум: ${maxTime}ms`);
    console.log(`  Медиана: ${medianTime}ms`);

    return {
      avg: avgTime,
      min: minTime,
      max: maxTime,
      median: medianTime,
      times: times
    };
  }

  /**
   * Тест deleteAllUserRatings() - проблема N+1
   */
  testDeleteAllRatings(db, userId) {
    console.log(`\nТест deleteAllUserRatings()...`);

    // Подсчитываем количество оценок для справки
    const ratingsCount = db.getRatingsGivenCount(userId);
    console.log(`  Удаляем ${ratingsCount} оценок...`);

    const startTime = Date.now();
    db.deleteAllUserRatings(userId);
    const duration = Date.now() - startTime;

    console.log(`  Время выполнения: ${duration}ms`);
    console.log(`  Время на оценку: ${(duration / ratingsCount).toFixed(2)}ms`);

    return {
      duration: duration,
      ratingsCount: ratingsCount,
      perRating: duration / ratingsCount
    };
  }

  /**
   * Тест getUserStats() - простой запрос для базовой проверки
   */
  testGetUserStats(db, iterations = 1000) {
    console.log(`\nТест getUserStats() (${iterations} итераций)...`);

    const times = [];

    for (let i = 0; i < iterations; i++) {
      const userId = 1000000 + Math.floor(Math.random() * 500) + 1;

      const startTime = Date.now();
      db.getUserStats(userId);
      const duration = Date.now() - startTime;

      times.push(duration);
    }

    const avgTime = times.reduce((a, b) => a + b, 0) / times.length;
    const minTime = Math.min(...times);
    const maxTime = Math.max(...times);

    console.log(`  Среднее: ${avgTime.toFixed(2)}ms`);
    console.log(`  Минимум: ${minTime}ms`);
    console.log(`  Максимум: ${maxTime}ms`);

    return {
      avg: avgTime,
      min: minTime,
      max: maxTime
    };
  }

  /**
   * Сравнить производительность двух версий
   */
  async compareVersions(userCount = 1000) {
    console.log('\n========================================');
    console.log('СРАВНЕНИЕ ПРОИЗВОДИТЕЛЬНОСТИ');
    console.log(`Количество тестовых пользователей: ${userCount}`);
    console.log('========================================');

    // Создаем временные БД
    const dbOriginalPath = 'test_original.db';
    const dbOptimizedPath = 'test_optimized.db';

    // Удаляем старые тестовые БД
    if (fs.existsSync(dbOriginalPath)) fs.unlinkSync(dbOriginalPath);
    if (fs.existsSync(dbOptimizedPath)) fs.unlinkSync(dbOptimizedPath);

    // ==================== ТЕСТ ОРИГИНАЛЬНОЙ ВЕРСИИ ====================
    console.log('\n\n========================================');
    console.log('ТЕСТ ОРИГИНАЛЬНОЙ ВЕРСИИ (database.js)');
    console.log('========================================');

    const dbOriginal = new DatabaseManager(dbOriginalPath);
    const createTimeOriginal = this.createTestData(dbOriginal, userCount);

    const testUserId = 1000001;

    this.results.original.getRandomUser = this.testGetRandomUser(dbOriginal, testUserId, 50);
    this.results.original.addRating = this.testAddRating(dbOriginal, testUserId, 50);
    this.results.original.getUserStats = this.testGetUserStats(dbOriginal, 500);
    this.results.original.deleteAllRatings = this.testDeleteAllRatings(dbOriginal, testUserId);
    this.results.original.createTime = createTimeOriginal;

    dbOriginal.close();

    // ==================== ТЕСТ ОПТИМИЗИРОВАННОЙ ВЕРСИИ ====================
    console.log('\n\n========================================');
    console.log('ТЕСТ ОПТИМИЗИРОВАННОЙ ВЕРСИИ (database_optimized.js)');
    console.log('========================================');

    const dbOptimized = new DatabaseManagerOptimized(dbOptimizedPath);
    const createTimeOptimized = this.createTestData(dbOptimized, userCount);

    this.results.optimized.getRandomUser = this.testGetRandomUser(dbOptimized, testUserId, 50);
    this.results.optimized.addRating = this.testAddRating(dbOptimized, testUserId, 50);
    this.results.optimized.getUserStats = this.testGetUserStats(dbOptimized, 500);
    this.results.optimized.deleteAllRatings = this.testDeleteAllRatings(dbOptimized, testUserId);
    this.results.optimized.createTime = createTimeOptimized;

    // Тест специфичных методов оптимизированной версии
    console.log('\n--- Дополнительные тесты оптимизированной версии ---');

    const updateScoresStart = Date.now();
    dbOptimized.updateAllUserScores();
    const updateScoresDuration = Date.now() - updateScoresStart;
    console.log(`updateAllUserScores(): ${updateScoresDuration}ms`);
    this.results.optimized.updateScores = updateScoresDuration;

    const optimizeStart = Date.now();
    dbOptimized.optimizeDatabase();
    const optimizeDuration = Date.now() - optimizeStart;
    console.log(`optimizeDatabase(): ${optimizeDuration}ms`);
    this.results.optimized.optimize = optimizeDuration;

    console.log('\n--- Метрики производительности ---');
    const metrics = dbOptimized.getPerformanceMetrics();
    console.log(`Размер БД: ${metrics.dbSizeMB} MB`);
    console.log(`Пользователей: ${metrics.userCount}`);
    console.log(`Оценок: ${metrics.ratingCount}`);
    console.log(`Жалоб: ${metrics.complaintCount}`);

    dbOptimized.close();

    // ==================== СРАВНЕНИЕ РЕЗУЛЬТАТОВ ====================
    this.compareResults();

    // Очистка
    if (fs.existsSync(dbOriginalPath)) fs.unlinkSync(dbOriginalPath);
    if (fs.existsSync(dbOptimizedPath)) fs.unlinkSync(dbOptimizedPath);
    if (fs.existsSync(dbOriginalPath + '-shm')) fs.unlinkSync(dbOriginalPath + '-shm');
    if (fs.existsSync(dbOriginalPath + '-wal')) fs.unlinkSync(dbOriginalPath + '-wal');
    if (fs.existsSync(dbOptimizedPath + '-shm')) fs.unlinkSync(dbOptimizedPath + '-shm');
    if (fs.existsSync(dbOptimizedPath + '-wal')) fs.unlinkSync(dbOptimizedPath + '-wal');
  }

  /**
   * Сравнить и вывести результаты
   */
  compareResults() {
    console.log('\n\n========================================');
    console.log('СРАВНЕНИЕ РЕЗУЛЬТАТОВ');
    console.log('========================================');

    const tests = [
      {
        name: 'getRandomUser() (avg)',
        original: this.results.original.getRandomUser.avg,
        optimized: this.results.optimized.getRandomUser.avg
      },
      {
        name: 'getRandomUser() (median)',
        original: this.results.original.getRandomUser.median,
        optimized: this.results.optimized.getRandomUser.median
      },
      {
        name: 'getRandomUser() (max)',
        original: this.results.original.getRandomUser.max,
        optimized: this.results.optimized.getRandomUser.max
      },
      {
        name: 'addRating() (avg)',
        original: this.results.original.addRating.avg,
        optimized: this.results.optimized.addRating.avg
      },
      {
        name: 'addRating() (median)',
        original: this.results.original.addRating.median,
        optimized: this.results.optimized.addRating.median
      },
      {
        name: 'getUserStats() (avg)',
        original: this.results.original.getUserStats.avg,
        optimized: this.results.optimized.getUserStats.avg
      },
      {
        name: 'deleteAllUserRatings()',
        original: this.results.original.deleteAllRatings.duration,
        optimized: this.results.optimized.deleteAllRatings.duration
      },
      {
        name: 'Создание данных',
        original: this.results.original.createTime,
        optimized: this.results.optimized.createTime
      }
    ];

    console.log('\n┌─────────────────────────────────┬──────────────┬──────────────┬────────────────┐');
    console.log('│ Тест                            │ Оригинал     │ Оптимизация  │ Улучшение      │');
    console.log('├─────────────────────────────────┼──────────────┼──────────────┼────────────────┤');

    for (const test of tests) {
      const improvement = test.original / test.optimized;
      const improvementPercent = ((test.original - test.optimized) / test.original * 100).toFixed(1);

      const originalStr = test.original.toFixed(2) + 'ms';
      const optimizedStr = test.optimized.toFixed(2) + 'ms';
      const improvementStr = improvement >= 1
        ? `${improvement.toFixed(2)}x быстрее`
        : `${(1/improvement).toFixed(2)}x медленнее`;

      // Эмодзи для визуализации
      const emoji = improvement >= 2 ? '🚀' :
                    improvement >= 1.5 ? '✅' :
                    improvement >= 1 ? '👍' :
                    improvement >= 0.9 ? '➖' : '⚠️';

      console.log(`│ ${this.padRight(test.name, 31)} │ ${this.padLeft(originalStr, 12)} │ ${this.padLeft(optimizedStr, 12)} │ ${emoji} ${this.padRight(improvementStr, 12)} │`);
    }

    console.log('└─────────────────────────────────┴──────────────┴──────────────┴────────────────┘');

    // Общая оценка
    console.log('\n========================================');
    console.log('ОБЩАЯ ОЦЕНКА');
    console.log('========================================');

    const totalImprovement = {
      getRandomUser: this.results.original.getRandomUser.avg / this.results.optimized.getRandomUser.avg,
      addRating: this.results.original.addRating.avg / this.results.optimized.addRating.avg,
      deleteAllRatings: this.results.original.deleteAllRatings.duration / this.results.optimized.deleteAllRatings.duration,
      getUserStats: this.results.original.getUserStats.avg / this.results.optimized.getUserStats.avg
    };

    console.log(`\ngetRandomUser():        ${totalImprovement.getRandomUser.toFixed(2)}x быстрее`);
    console.log(`addRating():            ${totalImprovement.addRating.toFixed(2)}x быстрее`);
    console.log(`deleteAllUserRatings(): ${totalImprovement.deleteAllRatings.toFixed(2)}x быстрее`);
    console.log(`getUserStats():         ${totalImprovement.getUserStats.toFixed(2)}x быстрее`);

    const avgImprovement = (
      totalImprovement.getRandomUser +
      totalImprovement.addRating +
      totalImprovement.deleteAllRatings +
      totalImprovement.getUserStats
    ) / 4;

    console.log(`\nСреднее улучшение:      ${avgImprovement.toFixed(2)}x быстрее`);

    if (avgImprovement >= 5) {
      console.log('\n✅ ОТЛИЧНО! Значительное улучшение производительности!');
    } else if (avgImprovement >= 2) {
      console.log('\n👍 ХОРОШО! Заметное улучшение производительности.');
    } else if (avgImprovement >= 1.2) {
      console.log('\n➕ Небольшое улучшение производительности.');
    } else {
      console.log('\n⚠️ Улучшение производительности минимально.');
    }

    // Сохраняем результаты в JSON
    const resultsJson = {
      timestamp: new Date().toISOString(),
      original: this.results.original,
      optimized: this.results.optimized,
      improvement: totalImprovement
    };

    fs.writeFileSync('performance_test_results.json', JSON.stringify(resultsJson, null, 2));
    console.log('\nРезультаты сохранены в performance_test_results.json');
  }

  padRight(str, length) {
    return str + ' '.repeat(Math.max(0, length - str.length));
  }

  padLeft(str, length) {
    return ' '.repeat(Math.max(0, length - str.length)) + str;
  }
}

// ==================== ЗАПУСК ТЕСТОВ ====================

const tester = new PerformanceTester();

// Можно указать количество тестовых пользователей (по умолчанию 1000)
const userCount = process.argv[2] ? parseInt(process.argv[2]) : 1000;

console.log(`
╔═══════════════════════════════════════════════════════╗
║  ТЕСТ ПРОИЗВОДИТЕЛЬНОСТИ DATABASE.JS                 ║
║                                                       ║
║  Сравнение оригинальной и оптимизированной версий    ║
╚═══════════════════════════════════════════════════════╝
`);

tester.compareVersions(userCount).catch(console.error);
