const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const base = 'C:\\Users\\Пользователь\\Downloads\\База фоток';
const serverMale = '/root/dating-bot/photos/male/';
const serverFemale = '/root/dating-bot/photos/female/';

// Find photo folders dynamically
let malePath = null;
let femalePath = null;

try {
  const items = fs.readdirSync(base);
  for (const item of items) {
    const itemPath = path.join(base, item);
    if (fs.statSync(itemPath).isDirectory()) {
      const subItems = fs.readdirSync(itemPath);
      let folderIndex = 0;
      for (const sub of subItems) {
        const subPath = path.join(itemPath, sub);
        if (fs.statSync(subPath).isDirectory()) {
          if (folderIndex === 0) {
            malePath = subPath;
          } else {
            femalePath = subPath;
          }
          folderIndex++;
        }
      }
    }
  }
} catch(e) {
  console.log('Error finding folders:', e.message);
  process.exit(1);
}

console.log('Male path:', malePath);
console.log('Female path:', femalePath);

if (!malePath || !femalePath) {
  console.log('Could not find photo folders');
  process.exit(1);
}

function copyPhotos(folderPath, serverPath, gender) {
  console.log(`\nCopying ${gender} photos from ${folderPath}...`);
  const photos = fs.readdirSync(folderPath).filter(f => /\.(jpg|jpeg|png)$/i.test(f));
  console.log(`Found ${photos.length} photos`);

  for (const photo of photos) {
    const localFile = path.join(folderPath, photo);
    const cmd = `scp -o StrictHostKeyChecking=no "${localFile}" root@31.172.74.72:${serverPath}`;
    try {
      execSync(cmd, { stdio: 'pipe', timeout: 30000 });
      console.log(`  OK: ${photo}`);
    } catch (e) {
      console.log(`  FAIL: ${photo} - ${e.message}`);
    }
  }
}

copyPhotos(malePath, serverMale, 'male');
copyPhotos(femalePath, serverFemale, 'female');

console.log('\nDone!');
