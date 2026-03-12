const DatabaseManager = require('./database.js');
const db = new DatabaseManager('dating_bot.db');

console.log('=== ИСПРАВЛЕНИЕ КОНСИСТЕНТНОСТИ БАЗЫ ===\n');

// Исправляем total_ratings_received для всех пользователей
const fixReceived = db.db.prepare(`
  UPDATE users SET total_ratings_received = (
    SELECT COUNT(*) FROM ratings WHERE to_user_id = users.user_id
  )
`);
const receivedResult = fixReceived.run();
console.log('Исправлено total_ratings_received:', receivedResult.changes, 'записей');

// Исправляем total_ratings_given для всех пользователей
const fixGiven = db.db.prepare(`
  UPDATE users SET total_ratings_given = (
    SELECT COUNT(*) FROM ratings WHERE from_user_id = users.user_id
  )
`);
const givenResult = fixGiven.run();
console.log('Исправлено total_ratings_given:', givenResult.changes, 'записей');

// Исправляем average_rating для всех пользователей
const fixAvg = db.db.prepare(`
  UPDATE users SET average_rating = COALESCE(
    (SELECT AVG(rating) FROM ratings WHERE to_user_id = users.user_id),
    0
  )
`);
const avgResult = fixAvg.run();
console.log('Исправлено average_rating:', avgResult.changes, 'записей');

// Проверяем результат
console.log('\n=== ПРОВЕРКА ПОСЛЕ ИСПРАВЛЕНИЯ ===');

const sumReceived = db.db.prepare('SELECT SUM(total_ratings_received) as sum FROM users').get();
const sumGiven = db.db.prepare('SELECT SUM(total_ratings_given) as sum FROM users').get();
const actualRatings = db.db.prepare('SELECT COUNT(*) as count FROM ratings').get();

console.log('SUM(total_ratings_received):', sumReceived.sum);
console.log('SUM(total_ratings_given):', sumGiven.sum);
console.log('COUNT(*) FROM ratings:', actualRatings.count);

if (sumReceived.sum === actualRatings.count && sumGiven.sum === actualRatings.count) {
  console.log('\nБаза данных теперь КОНСИСТЕНТНА!');
} else {
  console.log('\nОШИБКА: Счетчики все еще не совпадают!');
}

db.close();
