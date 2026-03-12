const DatabaseManager = require('./database.js');
const db = new DatabaseManager('dating_bot.db');

// Показываем распределение оценок по анкетам
const distribution = db.db.prepare(`
  SELECT
    total_ratings_received as ratings,
    COUNT(*) as profiles
  FROM users
  WHERE is_active = 1
  GROUP BY total_ratings_received
  ORDER BY total_ratings_received
`).all();

console.log('=== РАСПРЕДЕЛЕНИЕ ОЦЕНОК ПО АНКЕТАМ ===');
console.log('Оценок | Количество анкет');
console.log('-------|------------------');
distribution.forEach(r => {
  const bar = '█'.repeat(Math.min(r.profiles, 30));
  console.log(r.ratings.toString().padStart(6) + ' | ' + r.profiles.toString().padStart(3) + ' ' + bar);
});

// Топ-10 анкет по количеству оценок
const top = db.db.prepare(`
  SELECT name, gender, total_ratings_received, average_rating
  FROM users
  WHERE is_active = 1
  ORDER BY total_ratings_received DESC
  LIMIT 10
`).all();

console.log('\n=== ТОП-10 АНКЕТ ПО ЧИСЛУ ОЦЕНОК ===');
console.log('Имя              | Пол  | Оценок | Рейтинг');
console.log('-----------------|------|--------|--------');
top.forEach(r => {
  const gender = r.gender === 'male' ? 'М' : 'Ж';
  const rating = r.average_rating ? r.average_rating.toFixed(1) : '0.0';
  console.log(
    r.name.substring(0,16).padEnd(16) + ' | ' +
    gender.padEnd(4) + ' | ' +
    r.total_ratings_received.toString().padStart(6) + ' | ' +
    rating
  );
});

// Статистика
const stats = db.getGlobalStats();
const avgRatings = db.db.prepare(`
  SELECT AVG(total_ratings_received) as avg,
         MIN(total_ratings_received) as min,
         MAX(total_ratings_received) as max
  FROM users WHERE is_active = 1
`).get();

console.log('\n=== ОБЩАЯ СТАТИСТИКА ===');
console.log('Всего анкет:', stats.totalUsers);
console.log('Всего оценок:', stats.totalRatings);
console.log('Среднее оценок на анкету:', avgRatings.avg ? avgRatings.avg.toFixed(2) : '0');
console.log('Минимум оценок:', avgRatings.min);
console.log('Максимум оценок:', avgRatings.max);
console.log('Разброс (max-min):', avgRatings.max - avgRatings.min);

db.close();
