const { Scenes, Markup } = require('telegraf');

// ID групп модерации
const MODERATION_GROUP_IDS = [-1003626454458, -5012055512];

// Функция проверки подписки на канал
async function checkSubscription(ctx, userId) {
  try {
    const channelUsername = ctx.db.getSetting('channel_username');
    if (!channelUsername) return true;

    const member = await ctx.telegram.getChatMember(`@${channelUsername}`, userId);
    console.log('Profile subscription check:', userId, member.status);
    return ['member', 'administrator', 'creator'].includes(member.status);
  } catch (e) {
    console.error('Error checking subscription:', e.message);
    return false;
  }
}

const profileScene = new Scenes.BaseScene('profile');

// Показать профиль
async function showProfile(ctx) {
  const userId = ctx.from.id;
  const user = ctx.db.getUser(userId);

  if (!user) {
    await ctx.reply('Ваша анкета не найдена. Пожалуйста, зарегистрируйтесь.');
    return ctx.scene.enter('registration');
  }

  const stats = ctx.db.getUserStats(userId);
  const averageRating = stats?.average_rating ? stats.average_rating.toFixed(1) : '0.0';
  const totalRatings = stats?.total_ratings_received || 0;

  const genderText = user.gender === 'male' ? 'Мужчина' : 'Женщина';
  const profileText = `Имя: ${user.name}\nПол: ${genderText}\nВаша статистика\n\n— Оценка внешности ${averageRating} из 10\n— Вас оценили ${totalRatings} чел.`;

  const keyboard = Markup.inlineKeyboard([
    [Markup.button.callback('Изменить анкету', 'edit_profile')],
    [Markup.button.callback('Удалить свои оценки', 'delete_ratings')],
    [Markup.button.callback('Удалить анкету', 'delete_profile')],
    [Markup.button.callback('Назад в меню', 'back_to_menu')]
  ]);

  try {
    if (user.video_file_id) {
      await ctx.replyWithVideo(user.video_file_id, { caption: profileText, ...keyboard });
    } else if (user.photo_file_id) {
      await ctx.replyWithPhoto(user.photo_file_id, { caption: profileText, ...keyboard });
    } else {
      await ctx.reply(profileText, keyboard);
    }
  } catch (e) {
    console.log('Photo error:', e.message);
    await ctx.reply(profileText + '\n\n⚠️ Фото недоступно.', keyboard);
  }
}

// Вход в сцену
profileScene.enter(async (ctx) => {
  try {
    ctx.session.profileState = { waitingFor: null };

    const userId = ctx.from.id;
    const isSubscribed = await checkSubscription(ctx, userId);

    if (!isSubscribed) {
      const channelLink = ctx.db.getSetting('channel_link') || 'https://t.me/testkanalbotznakomstv';
      const keyboard = Markup.inlineKeyboard([
        [Markup.button.url('Подписаться', channelLink)],
        [Markup.button.callback('Я подписался', 'check_profile_subscription')],
        [Markup.button.callback('Назад в меню', 'back_to_menu')]
      ]);
      await ctx.reply(`Для просмотра профиля подпишитесь на наш канал:\n${channelLink}`, keyboard);
      return;
    }

    await showProfile(ctx);
  } catch (error) {
    console.error('Error in profile scene:', error);
    await ctx.reply('Произошла ошибка. Попробуйте позже.').catch(() => {});
  }
});

// Проверка подписки
profileScene.action('check_profile_subscription', async (ctx) => {
  await ctx.answerCbQuery().catch(() => {});
  const isSubscribed = await checkSubscription(ctx, ctx.from.id);
  if (isSubscribed) {
    await showProfile(ctx);
  } else {
    await ctx.reply('Вы ещё не подписаны на канал.');
  }
});

// Назад в меню
profileScene.action('back_to_menu', async (ctx) => {
  await ctx.answerCbQuery().catch(() => {});
  return ctx.scene.enter('menu');
});

// Изменить анкету
profileScene.action('edit_profile', async (ctx) => {
  await ctx.answerCbQuery().catch(() => {});
  const keyboard = Markup.inlineKeyboard([
    [Markup.button.callback('Имя', 'edit_name')],
    [Markup.button.callback('Пол', 'edit_gender')],
    [Markup.button.callback('Кого показывать', 'edit_preference')],
    [Markup.button.callback('Фото или видео', 'edit_photo')],
    [Markup.button.callback('Назад', 'back_to_profile')]
  ]);
  await ctx.reply('Выберите что изменить:', keyboard);
});

// Назад в профиль
profileScene.action('back_to_profile', async (ctx) => {
  await ctx.answerCbQuery().catch(() => {});
  ctx.session.profileState = { waitingFor: null };
  await showProfile(ctx);
});

// Назад в меню редактирования
profileScene.action('back_to_edit_menu', async (ctx) => {
  await ctx.answerCbQuery().catch(() => {});
  ctx.session.profileState = { waitingFor: null };
  const keyboard = Markup.inlineKeyboard([
    [Markup.button.callback('Имя', 'edit_name')],
    [Markup.button.callback('Пол', 'edit_gender')],
    [Markup.button.callback('Кого показывать', 'edit_preference')],
    [Markup.button.callback('Фото или видео', 'edit_photo')],
    [Markup.button.callback('Назад', 'back_to_profile')]
  ]);
  await ctx.reply('Выберите что изменить:', keyboard);
});

// Удалить оценки
profileScene.action('delete_ratings', async (ctx) => {
  await ctx.answerCbQuery().catch(() => {});
  ctx.db.deleteReceivedRatings(ctx.from.id);
  await ctx.reply('Ваши оценки удалены! Рейтинг сброшен.');
  return ctx.scene.enter('menu');
});

// Удалить анкету
profileScene.action('delete_profile', async (ctx) => {
  await ctx.answerCbQuery().catch(() => {});
  ctx.db.deleteUser(ctx.from.id);
  const keyboard = Markup.inlineKeyboard([
    [Markup.button.callback('Создать новую анкету', 'create_new')],
    [Markup.button.callback('Выйти', 'back_to_menu')]
  ]);
  await ctx.reply('Ваша анкета удалена.', keyboard);
});

// Создать новую анкету
profileScene.action('create_new', async (ctx) => {
  await ctx.answerCbQuery().catch(() => {});
  return ctx.scene.enter('registration');
});

// Редактировать имя
profileScene.action('edit_name', async (ctx) => {
  await ctx.answerCbQuery().catch(() => {});
  ctx.session.profileState = { waitingFor: 'name' };
  await ctx.reply('Введите новое имя:', Markup.inlineKeyboard([[Markup.button.callback('Назад', 'back_to_edit_menu')]]));
});

// Редактировать пол
profileScene.action('edit_gender', async (ctx) => {
  await ctx.answerCbQuery().catch(() => {});
  const keyboard = Markup.inlineKeyboard([
    [Markup.button.callback('Женщина', 'set_gender_female')],
    [Markup.button.callback('Мужчина', 'set_gender_male')],
    [Markup.button.callback('Назад', 'back_to_edit_menu')]
  ]);
  await ctx.reply('Выбери пол:', keyboard);
});

// Редактировать фото
profileScene.action('edit_photo', async (ctx) => {
  await ctx.answerCbQuery().catch(() => {});
  ctx.session.profileState = { waitingFor: 'photo' };
  await ctx.reply('Пришлите новое фото или видео:', Markup.inlineKeyboard([[Markup.button.callback('Назад', 'back_to_edit_menu')]]));
});

// Редактировать предпочтения
profileScene.action('edit_preference', async (ctx) => {
  await ctx.answerCbQuery().catch(() => {});
  const keyboard = Markup.inlineKeyboard([
    [Markup.button.callback('Всех', 'set_pref_all')],
    [Markup.button.callback('Только парней', 'set_pref_male')],
    [Markup.button.callback('Только девушек', 'set_pref_female')],
    [Markup.button.callback('Назад', 'back_to_edit_menu')]
  ]);
  await ctx.reply('Кого показывать?', keyboard);
});

// Установить пол
profileScene.action('set_gender_female', async (ctx) => {
  await ctx.answerCbQuery().catch(() => {});
  ctx.db.updateUserGender(ctx.from.id, 'female');
  await ctx.reply('Пол изменен!');
  await showProfile(ctx);
});

profileScene.action('set_gender_male', async (ctx) => {
  await ctx.answerCbQuery().catch(() => {});
  ctx.db.updateUserGender(ctx.from.id, 'male');
  await ctx.reply('Пол изменен!');
  await showProfile(ctx);
});

// Установить предпочтения
profileScene.action('set_pref_all', async (ctx) => {
  await ctx.answerCbQuery().catch(() => {});
  ctx.db.updateUserPreference(ctx.from.id, 'all');
  await ctx.reply('Настройки изменены!');
  await showProfile(ctx);
});

profileScene.action('set_pref_male', async (ctx) => {
  await ctx.answerCbQuery().catch(() => {});
  ctx.db.updateUserPreference(ctx.from.id, 'male');
  await ctx.reply('Настройки изменены!');
  await showProfile(ctx);
});

profileScene.action('set_pref_female', async (ctx) => {
  await ctx.answerCbQuery().catch(() => {});
  ctx.db.updateUserPreference(ctx.from.id, 'female');
  await ctx.reply('Настройки изменены!');
  await showProfile(ctx);
});

// Обработка текста (имя)
profileScene.on('text', async (ctx) => {
  if (ctx.session.profileState?.waitingFor === 'name') {
    const newName = ctx.message.text.trim();
    if (newName.length < 2 || newName.length > 30) {
      await ctx.reply('Имя должно быть от 2 до 30 символов.');
      return;
    }
    ctx.db.updateUserName(ctx.from.id, newName);
    ctx.session.profileState = { waitingFor: null };
    await ctx.reply('Имя изменено!');
    await showProfile(ctx);
  }
});

// Функция отправки на модерацию при смене фото
async function sendPhotoToModeration(ctx, userId, fileId, isVideo) {
  try {
    const user = ctx.db.getUser(userId);
    if (!user) return;

    // Ставим статус на модерации
    ctx.db.db.prepare('UPDATE users SET moderation_status = ? WHERE user_id = ?').run('pending', userId);

    const genderText = user.gender === 'male' ? 'Мужской' : 'Женский';
    const caption = `📝 ИЗМЕНЕНИЕ ФОТО\n\n` +
      `🆔 ID: ${userId}\n` +
      `📛 Имя: ${user.name}\n` +
      `👤 Username: @${user.username || 'нет'}\n` +
      `⚧ Пол: ${genderText}`;

    const keyboard = Markup.inlineKeyboard([
      [
        Markup.button.callback('✅ Одобрить', `reg_approve_${userId}`),
        Markup.button.callback('❌ Отклонить', `reg_reject_${userId}`)
      ]
    ]);

    for (const groupId of MODERATION_GROUP_IDS) {
      try {
        if (isVideo) {
          await ctx.telegram.sendVideo(groupId, fileId, { caption, ...keyboard });
        } else {
          await ctx.telegram.sendPhoto(groupId, fileId, { caption, ...keyboard });
        }
      } catch (e) {
        console.error(`Error sending to moderation group ${groupId}:`, e.message);
      }
    }
  } catch (e) {
    console.error('Error in sendPhotoToModeration:', e);
  }
}

// Обработка фото
profileScene.on('photo', async (ctx) => {
  if (ctx.session.profileState?.waitingFor === 'photo') {
    const fileId = ctx.message.photo[ctx.message.photo.length - 1].file_id;
    ctx.db.updateUserPhoto(ctx.from.id, fileId, false);
    ctx.session.profileState = { waitingFor: null };

    // Отправляем на модерацию
    await sendPhotoToModeration(ctx, ctx.from.id, fileId, false);

    await ctx.reply('Фото изменено! Отправлено на модерацию.');
    await showProfile(ctx);
  }
});

// Обработка видео
profileScene.on('video', async (ctx) => {
  if (ctx.session.profileState?.waitingFor === 'photo') {
    const fileId = ctx.message.video.file_id;
    ctx.db.updateUserPhoto(ctx.from.id, fileId, true);
    ctx.session.profileState = { waitingFor: null };

    // Отправляем на модерацию
    await sendPhotoToModeration(ctx, ctx.from.id, fileId, true);

    await ctx.reply('Видео изменено! Отправлено на модерацию.');
    await showProfile(ctx);
  }
});

module.exports = profileScene;
