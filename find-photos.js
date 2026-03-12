const fs = require('fs');
const path = require('path');

const base = 'C:\\Users\\Пользователь\\Downloads\\База фоток';

try {
  const items = fs.readdirSync(base);
  for (const item of items) {
    const itemPath = path.join(base, item);
    if (fs.statSync(itemPath).isDirectory()) {
      const subItems = fs.readdirSync(itemPath);
      for (const sub of subItems) {
        const subPath = path.join(itemPath, sub);
        if (fs.statSync(subPath).isDirectory()) {
          const photos = fs.readdirSync(subPath).filter(f => /\.(jpg|jpeg|png)$/i.test(f));
          console.log('PATH:', subPath);
          console.log('PHOTOS:', photos.length);
          if (photos.length > 0) {
            console.log('FIRST:', photos[0]);
          }
          console.log('---');
        }
      }
    }
  }
} catch(e) {
  console.log('Error:', e.message);
}
