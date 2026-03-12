const DatabaseManager = require('./database.js');
const db = new DatabaseManager('dating_bot.db');

console.log('=== ПРОВЕРКА КОНСИСТЕНТНОСТИ БАЗЫ ===\n');

// 1. Пользователи с неверным счетчиком полученных оценок
const wrongReceived = db.db.prepare(`
  SELECT u.user_id, u.name, u.total_ratings_received as stored,
    (SELECT COUNT(*) FROM ratings WHERE to_user_id = u.user_id) as actual
  FROM users u
  WHERE u.total_ratings_received != (SELECT COUNT(*) FROM ratings WHERE to_user_id = u.user_id)
`).all();
console.log('Неверный total_ratings_received:', wrongReceived.length);
if (wrongReceived.length > 0) {
  console.log('Примеры:');
  wrongReceived.slice(0, 5).forEach(r => {
    console.log(`  ${r.name}: stored=${r.stored}, actual=${r.actual}`);
  });
}

// 2. Пользователи с неверным счетчиком отданных оценок
const wrongGiven = db.db.prepare(`
  SELECT u.user_id, u.name, u.total_ratings_given as stored,
    (SELECT COUNT(*) FROM ratings WHERE from_user_id = u.user_id) as actual
  FROM users u
  WHERE u.total_ratings_given != (SELECT COUNT(*) FROM ratings WHERE from_user_id = u.user_id)
`).all();
console.log('\nНеверный total_ratings_given:', wrongGiven.length);
if (wrongGiven.length > 0) {
  console.log('Примеры:');
  wrongGiven.slice(0, 5).forEach(r => {
    console.log(`  ${r.name}: stored=${r.stored}, actual=${r.actual}`);
  });
}

// 3. Неверный средний рейтинг
const wrongAvg = db.db.prepare(`
  SELECT u.user_id, u.name, u.average_rating as stored,
    (SELECT AVG(rating) FROM ratings WHERE to_user_id = u.user_id) as actual
  FROM users u
  WHERE u.total_ratings_received > 0
    AND ABS(u.average_rating - COALESCE((SELECT AVG(rating) FROM ratings WHERE to_user_id = u.user_id), 0)) > 0.1
`).all();
console.log('\nНеверный average_rating:', wrongAvg.length);
if (wrongAvg.length > 0) {
  console.log('Примеры:');
  wrongAvg.slice(0, 5).forEach(r => {
    console.log(`  ${r.name}: stored=${r.stored?.toFixed(2)}, actual=${r.actual?.toFixed(2)}`);
  });
}

// 4. Общая статистика
const stats = db.getGlobalStats();
console.log('\n=== ОБЩАЯ СТАТИСТИКА ===');
console.log('Всего пользователей:', stats.totalUsers);
console.log('Всего оценок:', stats.totalRatings);
console.log('Всего жалоб:', stats.totalComplaints);

// 5. Сумма счетчиков vs реальное количество
const sumReceived = db.db.prepare('SELECT SUM(total_ratings_received) as sum FROM users').get();
const sumGiven = db.db.prepare('SELECT SUM(total_ratings_given) as sum FROM users').get();
const actualRatings = db.db.prepare('SELECT COUNT(*) as count FROM ratings').get();

console.log('\n=== СВЕРКА СЧЕТЧИКОВ ===');
console.log('SUM(total_ratings_received):', sumReceived.sum);
console.log('SUM(total_ratings_given):', sumGiven.sum);
console.log('COUNT(*) FROM ratings:', actualRatings.count);

if (sumReceived.sum !== actualRatings.count) {
  console.log('ОШИБКА: total_ratings_received не совпадает!');
}
if (sumGiven.sum !== actualRatings.count) {
  console.log('ОШИБКА: total_ratings_given не совпадает!');
}

db.close();
