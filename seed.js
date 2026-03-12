/**
 * Скрипт для добавления тестовых профилей в базу данных
 * Запуск: node seed.js
 */

const DatabaseManager = require('./database.js');

const db = new DatabaseManager();

// Тестовые пользователи
const testUsers = [
  // Мужчины (5)
  { user_id: 100001, username: 'test_alex', name: 'Александр', gender: 'male' },
  { user_id: 100002, username: 'test_dmitry', name: 'Дмитрий', gender: 'male' },
  { user_id: 100003, username: 'test_maxim', name: 'Максим', gender: 'male' },
  { user_id: 100004, username: 'test_sergey', name: 'Сергей', gender: 'male' },
  { user_id: 100005, username: 'test_andrey', name: 'Андрей', gender: 'male' },
  // Женщины (5)
  { user_id: 100006, username: 'test_anna', name: 'Анна', gender: 'female' },
  { user_id: 100007, username: 'test_maria', name: 'Мария', gender: 'female' },
  { user_id: 100008, username: 'test_elena', name: 'Елена', gender: 'female' },
  { user_id: 100009, username: 'test_olga', name: 'Ольга', gender: 'female' },
  { user_id: 100010, username: 'test_kate', name: 'Екатерина', gender: 'female' }
];

console.log('Добавление тестовых профилей...\n');

// Добавляем каждого пользователя
for (const user of testUsers) {
  try {
    // Создаем пользователя (без фото, но с активированной анкетой)
    const stmt = db.db.prepare(`
      INSERT OR REPLACE INTO users
      (user_id, username, name, gender, photo_file_id, video_file_id, is_active, total_ratings_given)
      VALUES (?, ?, ?, ?, NULL, NULL, 1, 10)
    `);
    stmt.run(user.user_id, user.username, user.name, user.gender);
    console.log(`✓ Добавлен: ${user.name} (@${user.username}) - ${user.gender === 'male' ? 'М' : 'Ж'}`);
  } catch (error) {
    console.error(`✗ Ошибка при добавлении ${user.name}:`, error.message);
  }
}

console.log('\n--- Проверка ---');
const stats = db.getGlobalStats();
console.log(`Всего пользователей: ${stats.totalUsers}`);
console.log(`Мужчин: ${stats.maleUsers}`);
console.log(`Женщин: ${stats.femaleUsers}`);

db.close();
console.log('\nГотово! Тестовые профили добавлены.');
console.log('\nВАЖНО: У тестовых профилей нет фото.');
console.log('Они будут показываться только как текст.');
