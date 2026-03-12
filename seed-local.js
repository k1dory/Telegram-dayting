const Database = require('./database');
const fs = require('fs');
const path = require('path');

const db = new Database();

// Имена для генерации
const maleNames = [
  'Александр', 'Дмитрий', 'Максим', 'Сергей', 'Андрей', 'Алексей', 'Артём', 'Илья', 'Кирилл', 'Михаил',
  'Иван', 'Егор', 'Никита', 'Владимир', 'Павел', 'Денис', 'Тимофей', 'Роман', 'Константин', 'Даниил'
];

const femaleNames = [
  'Анастасия', 'Мария', 'Дарья', 'Екатерина', 'Анна', 'Алина', 'Виктория', 'Полина', 'Ольга', 'Елена',
  'Ксения', 'Наталья', 'София', 'Юлия', 'Татьяна', 'Ирина', 'Светлана', 'Александра', 'Кристина', 'Вероника'
];

function generateFakeUserId() {
  return Math.floor(Math.random() * 900000000) + 100000000;
}

function getRandomName(gender) {
  const names = gender === 'male' ? maleNames : femaleNames;
  return names[Math.floor(Math.random() * names.length)];
}

function getPhotosFromFolder(folderPath) {
  try {
    const files = fs.readdirSync(folderPath);
    return files.filter(f => /\.(jpg|jpeg|png|gif)$/i.test(f));
  } catch (err) {
    console.error('Error reading folder:', folderPath, err.message);
    return [];
  }
}

function seedUsers() {
  console.log('Initializing database...');
  db.init();

  // Путь к фоткам на сервере (куда скопируем)
  const serverPhotosPath = '/root/dating-bot/photos';

  // Локальный путь к фоткам
  const localBasePath = 'C:\\Users\\Пользователь\\Downloads\\База фоток';

  // Находим папки
  let malePhotos = [];
  let femalePhotos = [];

  try {
    const items = fs.readdirSync(localBasePath);
    for (const item of items) {
      const itemPath = path.join(localBasePath, item);
      if (fs.statSync(itemPath).isDirectory()) {
        const subItems = fs.readdirSync(itemPath);
        for (const subItem of subItems) {
          const subPath = path.join(itemPath, subItem);
          if (fs.statSync(subPath).isDirectory()) {
            const folderName = subItem.toLowerCase();
            const photos = getPhotosFromFolder(subPath);

            // Определяем пол по названию папки
            if (folderName.includes('муж') || folderName.includes('male')) {
              malePhotos = photos.map(p => ({ file: p, folder: subPath }));
              console.log(`Found ${photos.length} male photos in ${subPath}`);
            } else if (folderName.includes('жен') || folderName.includes('female')) {
              femalePhotos = photos.map(p => ({ file: p, folder: subPath }));
              console.log(`Found ${photos.length} female photos in ${subPath}`);
            }
          }
        }
      }
    }
  } catch (err) {
    console.error('Error scanning folders:', err);
    return;
  }

  // Если не нашли по имени, просто берём первые две папки
  if (malePhotos.length === 0 && femalePhotos.length === 0) {
    console.log('Trying to find folders by structure...');
    try {
      const items = fs.readdirSync(localBasePath);
      for (const item of items) {
        const itemPath = path.join(localBasePath, item);
        if (fs.statSync(itemPath).isDirectory()) {
          const subItems = fs.readdirSync(itemPath);
          let folderIndex = 0;
          for (const subItem of subItems) {
            const subPath = path.join(itemPath, subItem);
            if (fs.statSync(subPath).isDirectory()) {
              const photos = getPhotosFromFolder(subPath);
              if (folderIndex === 0) {
                malePhotos = photos.map(p => ({ file: p, folder: subPath }));
                console.log(`Assigned ${photos.length} photos as MALE from ${subPath}`);
              } else {
                femalePhotos = photos.map(p => ({ file: p, folder: subPath }));
                console.log(`Assigned ${photos.length} photos as FEMALE from ${subPath}`);
              }
              folderIndex++;
            }
          }
        }
      }
    } catch (err) {
      console.error('Error:', err);
    }
  }

  let createdCount = 0;

  // Создаём мужские анкеты
  console.log('\nCreating male profiles...');
  for (let i = 0; i < malePhotos.length; i++) {
    const photo = malePhotos[i];
    const fakeUserId = generateFakeUserId();
    const name = getRandomName('male');

    // Путь на сервере
    const serverPhotoPath = `local:${serverPhotosPath}/male/${photo.file}`;

    try {
      db.createUser(fakeUserId, null, name, 'male', serverPhotoPath, null, 'all');
      db.db.prepare('UPDATE users SET is_active = 1 WHERE user_id = ?').run(fakeUserId);
      try { db.db.prepare('DELETE FROM moderation_queue WHERE user_id = ?').run(fakeUserId); } catch(e) {}
      createdCount++;
      console.log(`Created: ${name} (male) - ${photo.file}`);
    } catch (err) {
      console.error(`Error creating user:`, err.message);
    }
  }

  // Создаём женские анкеты
  console.log('\nCreating female profiles...');
  for (let i = 0; i < femalePhotos.length; i++) {
    const photo = femalePhotos[i];
    const fakeUserId = generateFakeUserId();
    const name = getRandomName('female');

    // Путь на сервере
    const serverPhotoPath = `local:${serverPhotosPath}/female/${photo.file}`;

    try {
      db.createUser(fakeUserId, null, name, 'female', serverPhotoPath, null, 'all');
      db.db.prepare('UPDATE users SET is_active = 1 WHERE user_id = ?').run(fakeUserId);
      try { db.db.prepare('DELETE FROM moderation_queue WHERE user_id = ?').run(fakeUserId); } catch(e) {}
      createdCount++;
      console.log(`Created: ${name} (female) - ${photo.file}`);
    } catch (err) {
      console.error(`Error creating user:`, err.message);
    }
  }

  console.log(`\n✅ Done! Created ${createdCount} fake users.`);
  console.log('\n📋 Next steps:');
  console.log('1. Copy photos to server:');
  console.log(`   scp -r "male_photos_folder" root@server:${serverPhotosPath}/male/`);
  console.log(`   scp -r "female_photos_folder" root@server:${serverPhotosPath}/female/`);
  console.log('2. Copy database to server');
  console.log('3. Restart bot');

  db.close();
}

seedUsers();
