require('dotenv/config');
const { Telegraf } = require('telegraf');
const Database = require('./database');
const fs = require('fs');
const path = require('path');

const bot = new Telegraf(process.env.BOT_TOKEN);
const db = new Database();

// ID чата куда отправлять фото для получения file_id (ваш ID)
const ADMIN_CHAT_ID = 406674570;

// Имена для генерации
const maleNames = [
  'Александр', 'Дмитрий', 'Максим', 'Сергей', 'Андрей', 'Алексей', 'Артём', 'Илья', 'Кирилл', 'Михаил',
  'Иван', 'Егор', 'Никита', 'Владимир', 'Павел', 'Денис', 'Тимофей', 'Роман', 'Константин', 'Даниил'
];

const femaleNames = [
  'Анастасия', 'Мария', 'Дарья', 'Екатерина', 'Анна', 'Алина', 'Виктория', 'Полина', 'Ольга', 'Елена',
  'Ксения', 'Наталья', 'София', 'Юлия', 'Татьяна', 'Ирина', 'Светлана', 'Александра', 'Кристина', 'Вероника'
];

// Генерация случайного ID пользователя (фейковый)
function generateFakeUserId() {
  return Math.floor(Math.random() * 900000000) + 100000000;
}

// Получение случайного имени
function getRandomName(gender) {
  const names = gender === 'male' ? maleNames : femaleNames;
  return names[Math.floor(Math.random() * names.length)];
}

// Получение всех фото из папки
function getPhotosFromFolder(folderPath) {
  try {
    const files = fs.readdirSync(folderPath);
    return files.filter(f => /\.(jpg|jpeg|png|gif)$/i.test(f)).map(f => path.join(folderPath, f));
  } catch (err) {
    console.error('Error reading folder:', folderPath, err.message);
    return [];
  }
}

async function seedUsers() {
  console.log('Starting seed process...');

  // Базовый путь к фоткам
  const basePath = 'C:\\Users\\Пользователь\\Downloads\\База фоток';

  // Находим папки
  let folders = [];
  try {
    const items = fs.readdirSync(basePath);
    for (const item of items) {
      const itemPath = path.join(basePath, item);
      if (fs.statSync(itemPath).isDirectory()) {
        const subItems = fs.readdirSync(itemPath);
        for (const subItem of subItems) {
          const subPath = path.join(itemPath, subItem);
          if (fs.statSync(subPath).isDirectory()) {
            folders.push(subPath);
          }
        }
      }
    }
  } catch (err) {
    console.error('Error scanning folders:', err);
    return;
  }

  console.log('Found folders:', folders);

  let createdCount = 0;

  for (const folder of folders) {
    // Определяем пол по названию папки
    const folderName = path.basename(folder).toLowerCase();
    let gender = 'male';
    if (folderName.includes('ж') || folderName.includes('female') || folderName.includes('девушк') || folderName.includes('женщин')) {
      gender = 'female';
    }

    console.log(`Processing folder: ${folder} (gender: ${gender})`);

    const photos = getPhotosFromFolder(folder);
    console.log(`Found ${photos.length} photos`);

    for (const photoPath of photos) {
      try {
        // Генерируем данные пользователя
        const fakeUserId = generateFakeUserId();
        const name = getRandomName(gender);
        const preference = 'all';

        console.log(`Uploading photo for ${name} (${gender})...`);

        // Отправляем фото в Telegram чтобы получить file_id
        const result = await bot.telegram.sendPhoto(ADMIN_CHAT_ID, {
          source: fs.createReadStream(photoPath)
        }, {
          caption: `Seed: ${name} (${gender})`
        });

        const photoFileId = result.photo[result.photo.length - 1].file_id;

        // Создаём пользователя в БД
        db.createUser(fakeUserId, null, name, gender, photoFileId, null, preference);

        // Сразу одобряем (не нужна модерация для сидов)
        db.db.prepare('UPDATE users SET is_active = 1 WHERE user_id = ?').run(fakeUserId);

        // Удаляем из очереди модерации если есть
        db.db.prepare('DELETE FROM moderation_queue WHERE user_id = ?').run(fakeUserId);

        createdCount++;
        console.log(`Created user: ${name} (ID: ${fakeUserId})`);

        // Небольшая пауза чтобы не спамить API
        await new Promise(resolve => setTimeout(resolve, 500));

      } catch (err) {
        console.error(`Error processing ${photoPath}:`, err.message);
      }
    }
  }

  console.log(`\nDone! Created ${createdCount} fake users.`);
  db.close();
  process.exit(0);
}

seedUsers().catch(console.error);
