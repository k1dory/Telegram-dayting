require('dotenv').config();
const { Telegraf, session, Scenes, Markup } = require('telegraf');
const DatabaseManager = require('./database.js');

// Валидация токена
if (!process.env.BOT_TOKEN) {
  console.error('ERROR: BOT_TOKEN is not set in .env file');
  process.exit(1);
}

// ID администраторов (из .env или по умолчанию)
const ADMIN_IDS = (process.env.ADMIN_IDS || '406674570')
  .split(',')
  .map(id => parseInt(id.trim()))
  .filter(id => !isNaN(id) && id > 0);

if (ADMIN_IDS.length === 0) {
  console.error('WARNING: No valid ADMIN_IDS found, using default');
  ADMIN_IDS.push(406674570);
}

// Инициализация бота
const bot = new Telegraf(process.env.BOT_TOKEN);

// Инициализация базы данных
const db = new DatabaseManager();

// Функция проверки подписки на канал
async function checkSubscription(ctx, userId) {
  try {
    const channelUsername = db.getSetting('channel_username');
    if (!channelUsername) return true;

    const member = await ctx.telegram.getChatMember(`@${channelUsername}`, userId);
    return ['member', 'administrator', 'creator'].includes(member.status);
  } catch (error) {
    console.error('Error checking subscription:', error);
    return false;
  }
}

// Импорт сцен
const registrationScene = require('./scenes/registration');
const profileViewScene = require('./scenes/profileView');
const menuScene = require('./scenes/menu');
const profileScene = require('./scenes/profile');

// Создание Stage для управления сценами
const stage = new Scenes.Stage([
  registrationScene,
  profileViewScene,
  menuScene,
  profileScene
]);

// FIXED: Middleware order - db context first, then session, then stage
bot.use((ctx, next) => {
  ctx.db = db;
  return next();
});

// Настройка сессий
bot.use(session());
bot.use(stage.middleware());

// Глобальный middleware: если пользователь удалён - просим /start
bot.use(async (ctx, next) => {
  // Пропускаем команду /start
  if (ctx.message?.text === '/start') {
    return next();
  }

  // Пропускаем если нет from (системные сообщения)
  if (!ctx.from?.id) {
    return next();
  }

  // Проверяем есть ли пользователь в базе
  const user = db.getUser(ctx.from.id);

  // Если пользователя нет и это не /start - просим /start
  if (!user) {
    // Пропускаем callback от кнопок регистрации
    if (ctx.callbackQuery?.data?.startsWith('start_') ||
        ctx.callbackQuery?.data?.startsWith('gender_') ||
        ctx.callbackQuery?.data?.startsWith('pref_')) {
      return next();
    }

    await ctx.reply('Для начала работы с ботом отправьте /start');
    return;
  }

  return next();
});

// Обработчик команды /start
bot.command('start', async (ctx) => {
  try {
    const userId = ctx.from.id;
    const username = ctx.from.username;
    const firstName = ctx.from.first_name;

    console.log(`User started bot: ${userId} (@${username})`);

    // FIXED: Removed await - getUser is synchronous
    const user = db.getUser(userId);

    if (!user) {
      // Пользователь не зарегистрирован, запускаем регистрацию
      return ctx.scene.enter('registration');
    } else {
      // Пользователь уже зарегистрирован, показываем меню
      return ctx.scene.enter('menu');
    }
  } catch (error) {
    console.error('Error in /start command:', error);
    await ctx.reply(
      'Произошла ошибка при обработке команды. Пожалуйста, попробуйте позже.'
    );
  }
});

// Команда /menu - быстрый доступ к главному меню
bot.command('menu', async (ctx) => {
  try {
    const userId = ctx.from.id;
    // FIXED: Removed await - getUser is synchronous
    const user = db.getUser(userId);

    if (!user) {
      await ctx.reply(
        'Сначала нужно зарегистрироваться. Используйте /start для начала.'
      );
      return;
    }

    return ctx.scene.enter('menu');
  } catch (error) {
    console.error('Error in /menu command:', error);
    await ctx.reply('Произошла ошибка. Попробуйте снова.');
  }
});

// Команда /profile - просмотр своего профиля
bot.command('profile', async (ctx) => {
  try {
    const userId = ctx.from.id;
    // FIXED: Removed await - getUser is synchronous
    const user = db.getUser(userId);

    if (!user) {
      await ctx.reply(
        'Сначала нужно зарегистрироваться. Используйте /start для начала.'
      );
      return;
    }

    return ctx.scene.enter('profile');
  } catch (error) {
    console.error('Error in /profile command:', error);
    await ctx.reply('Произошла ошибка. Попробуйте снова.');
  }
});

// Команда /search - поиск анкет
bot.command('search', async (ctx) => {
  try {
    const userId = ctx.from.id;
    // FIXED: Removed await - getUser is synchronous
    const user = db.getUser(userId);

    if (!user) {
      await ctx.reply(
        'Сначала нужно зарегистрироваться. Используйте /start для начала.'
      );
      return;
    }

    return ctx.scene.enter('profileView');
  } catch (error) {
    console.error('Error in /search command:', error);
    await ctx.reply('Произошла ошибка. Попробуйте снова.');
  }
});

// Команда /stats - статистика пользователя (требует подписки на канал)
bot.command('stats', async (ctx) => {
  try {
    const userId = ctx.from.id;
    const user = db.getUser(userId);

    if (!user) {
      await ctx.reply(
        'Сначала нужно зарегистрироваться. Используйте /start для начала.'
      );
      return;
    }

    // Проверка подписки на канал
    const isSubscribed = await checkSubscription(ctx, userId);
    if (!isSubscribed) {
      const channelLink = db.getSetting('channel_link') || 'https://t.me/testkanalbotznakomstv';
      await ctx.reply(
        `Для просмотра статистики подпишитесь на наш канал:\n${channelLink}\n\nПосле подписки нажмите кнопку ниже.`,
        Markup.inlineKeyboard([
          [Markup.button.url('Подписаться', channelLink)],
          [Markup.button.callback('Проверить подписку', 'check_sub_stats')]
        ])
      );
      return;
    }

    const stats = db.getUserStats(userId);
    const remaining = db.getRatingsUntilActivation(userId);
    const isActive = remaining === 0;

    const statsMessage =
      `📊 Ваша статистика:\n\n` +
      `⭐ Средняя оценка: ${stats.average_rating ? stats.average_rating.toFixed(1) : '0.0'}/10\n` +
      `📥 Оценок получено: ${stats.total_ratings_received || 0}\n` +
      `📤 Оценок поставлено: ${stats.total_ratings_given || 0}\n\n` +
      (isActive
        ? `✅ Ваша анкета активна и видна другим`
        : `⏳ До активации анкеты: ${remaining} оценок`);

    await ctx.reply(statsMessage);
  } catch (error) {
    console.error('Error in /stats command:', error);
    await ctx.reply('Произошла ошибка при загрузке статистики.');
  }
});

// Проверка подписки для статистики
bot.action('check_sub_stats', async (ctx) => {
  try {
    await ctx.answerCbQuery();
    const userId = ctx.from.id;

    const isSubscribed = await checkSubscription(ctx, userId);
    if (!isSubscribed) {
      await ctx.reply('Вы ещё не подписаны на канал. Подпишитесь и попробуйте снова.');
      return;
    }

    const user = db.getUser(userId);
    if (!user) return;

    const stats = db.getUserStats(userId);
    const remaining = db.getRatingsUntilActivation(userId);
    const isActive = remaining === 0;

    const statsMessage =
      `📊 Ваша статистика:\n\n` +
      `⭐ Средняя оценка: ${stats.average_rating ? stats.average_rating.toFixed(1) : '0.0'}/10\n` +
      `📥 Оценок получено: ${stats.total_ratings_received || 0}\n` +
      `📤 Оценок поставлено: ${stats.total_ratings_given || 0}\n\n` +
      (isActive
        ? `✅ Ваша анкета активна и видна другим`
        : `⏳ До активации анкеты: ${remaining} оценок`);

    await ctx.reply(statsMessage);
  } catch (error) {
    console.error('Error checking subscription:', error);
    await ctx.reply('Произошла ошибка. Попробуйте позже.');
  }
});

// Команда /help - помощь
bot.command('help', async (ctx) => {
  const helpMessage =
    `Команды бота:\n\n` +
    `/start - Начало работы / Регистрация\n` +
    `/menu - Главное меню\n` +
    `/search - Искать анкеты\n` +
    `/profile - Моя анкета\n` +
    `/stats - Моя статистика\n` +
    `/help - Помощь\n\n` +
    `Возможности:\n` +
    `- Оценка анкет от 1 до 10\n` +
    `- Поиск анкет по полу\n` +
    `- Редактирование профиля\n` +
    `- Статистика оценок`;

  await ctx.reply(helpMessage);
});

// ==================== АДМИН-ПАНЕЛЬ ====================

// Команда /admin - админ-панель
bot.command('admin', async (ctx) => {
  try {
    if (!ADMIN_IDS.includes(ctx.from.id)) {
      await ctx.reply('У вас нет доступа к админ-панели.');
      return;
    }

    const pendingCount = db.getPendingCount();
    const globalStats = db.getGlobalStats();
    const channelLink = db.getSetting('channel_link') || 'Не установлена';

    const adminText =
      `🔐 Админ-панель\n\n` +
      `📊 Статистика:\n` +
      `• Всего пользователей: ${globalStats.totalUsers}\n` +
      `• Мужчин: ${globalStats.maleUsers}\n` +
      `• Женщин: ${globalStats.femaleUsers}\n` +
      `• Всего оценок: ${globalStats.totalRatings}\n` +
      `• Жалоб: ${globalStats.totalComplaints}\n\n` +
      `📝 На модерации: ${pendingCount}\n` +
      `🔗 Канал: ${channelLink}`;

    const keyboard = Markup.inlineKeyboard([
      [Markup.button.callback(`📝 Модерация (${pendingCount})`, 'admin_moderate')],
      [Markup.button.callback('🔗 Изменить канал', 'admin_change_channel')],
      [Markup.button.callback('🔄 Обновить', 'admin_refresh')],
      [Markup.button.callback('❌ Закрыть', 'admin_close')]
    ]);

    await ctx.reply(adminText, keyboard);
  } catch (error) {
    console.error('Error in /admin command:', error);
    await ctx.reply('Ошибка загрузки админ-панели.');
  }
});

// Обновить админ-панель
bot.action('admin_refresh', async (ctx) => {
  try {
    if (!ADMIN_IDS.includes(ctx.from.id)) return;
    await ctx.answerCbQuery('Обновлено');

    const pendingCount = db.getPendingCount();
    const globalStats = db.getGlobalStats();
    const channelLink = db.getSetting('channel_link') || 'Не установлена';

    const adminText =
      `🔐 Админ-панель\n\n` +
      `📊 Статистика:\n` +
      `• Всего пользователей: ${globalStats.totalUsers}\n` +
      `• Мужчин: ${globalStats.maleUsers}\n` +
      `• Женщин: ${globalStats.femaleUsers}\n` +
      `• Всего оценок: ${globalStats.totalRatings}\n` +
      `• Жалоб: ${globalStats.totalComplaints}\n\n` +
      `📝 На модерации: ${pendingCount}\n` +
      `🔗 Канал: ${channelLink}`;

    const keyboard = Markup.inlineKeyboard([
      [Markup.button.callback(`📝 Модерация (${pendingCount})`, 'admin_moderate')],
      [Markup.button.callback('🔗 Изменить канал', 'admin_change_channel')],
      [Markup.button.callback('🔄 Обновить', 'admin_refresh')],
      [Markup.button.callback('❌ Закрыть', 'admin_close')]
    ]);

    await ctx.editMessageText(adminText, keyboard);
  } catch (error) {
    console.error('Error refreshing admin panel:', error);
  }
});

// Модерация - показать следующую анкету
bot.action('admin_moderate', async (ctx) => {
  try {
    if (!ADMIN_IDS.includes(ctx.from.id)) return;
    await ctx.answerCbQuery();

    const pending = db.getPendingModeration();
    if (!pending) {
      await ctx.reply('Нет анкет на модерации.');
      return;
    }

    const genderText = pending.gender === 'male' ? 'Мужской' : 'Женский';
    const caption = `📝 Модерация анкеты\n\n` +
      `ID: ${pending.user_id}\n` +
      `Имя: ${pending.name}\n` +
      `Пол: ${genderText}\n` +
      `Username: @${pending.username || 'нет'}`;

    const keyboard = Markup.inlineKeyboard([
      [
        Markup.button.callback('✅ Одобрить', `mod_approve_${pending.moderation_id}`),
        Markup.button.callback('❌ Отклонить', `mod_reject_${pending.moderation_id}`)
      ],
      [Markup.button.callback('⏭ Пропустить', 'admin_moderate')],
      [Markup.button.callback('🔙 Назад', 'admin_back')]
    ]);

    if (pending.photo_file_id) {
      await ctx.replyWithPhoto(pending.photo_file_id, { caption, ...keyboard });
    } else if (pending.video_file_id) {
      await ctx.replyWithVideo(pending.video_file_id, { caption, ...keyboard });
    } else {
      await ctx.reply(caption, keyboard);
    }
  } catch (error) {
    console.error('Error in moderation:', error);
    await ctx.reply('Ошибка модерации.');
  }
});

// Одобрить анкету
bot.action(/mod_approve_(\d+)/, async (ctx) => {
  try {
    if (!ADMIN_IDS.includes(ctx.from.id)) return;

    const moderationId = parseInt(ctx.match[1]);
    db.approveUser(moderationId);

    await ctx.answerCbQuery('✅ Анкета одобрена');
    await ctx.reply('Анкета одобрена.');

    // Показать следующую
    const pending = db.getPendingModeration();
    if (pending) {
      const genderText = pending.gender === 'male' ? 'Мужской' : 'Женский';
      const caption = `📝 Модерация анкеты\n\n` +
        `ID: ${pending.user_id}\n` +
        `Имя: ${pending.name}\n` +
        `Пол: ${genderText}\n` +
        `Username: @${pending.username || 'нет'}`;

      const keyboard = Markup.inlineKeyboard([
        [
          Markup.button.callback('✅ Одобрить', `mod_approve_${pending.moderation_id}`),
          Markup.button.callback('❌ Отклонить', `mod_reject_${pending.moderation_id}`)
        ],
        [Markup.button.callback('⏭ Пропустить', 'admin_moderate')],
        [Markup.button.callback('🔙 Назад', 'admin_back')]
      ]);

      if (pending.photo_file_id) {
        await ctx.replyWithPhoto(pending.photo_file_id, { caption, ...keyboard });
      } else if (pending.video_file_id) {
        await ctx.replyWithVideo(pending.video_file_id, { caption, ...keyboard });
      }
    } else {
      await ctx.reply('Все анкеты проверены!');
    }
  } catch (error) {
    console.error('Error approving:', error);
  }
});

// Отклонить анкету
bot.action(/mod_reject_(\d+)/, async (ctx) => {
  try {
    if (!ADMIN_IDS.includes(ctx.from.id)) return;

    const moderationId = parseInt(ctx.match[1]);
    db.rejectUser(moderationId);

    await ctx.answerCbQuery('❌ Анкета отклонена');
    await ctx.reply('Анкета отклонена и деактивирована.');

    // Показать следующую
    const pending = db.getPendingModeration();
    if (pending) {
      const genderText = pending.gender === 'male' ? 'Мужской' : 'Женский';
      const caption = `📝 Модерация анкеты\n\n` +
        `ID: ${pending.user_id}\n` +
        `Имя: ${pending.name}\n` +
        `Пол: ${genderText}\n` +
        `Username: @${pending.username || 'нет'}`;

      const keyboard = Markup.inlineKeyboard([
        [
          Markup.button.callback('✅ Одобрить', `mod_approve_${pending.moderation_id}`),
          Markup.button.callback('❌ Отклонить', `mod_reject_${pending.moderation_id}`)
        ],
        [Markup.button.callback('⏭ Пропустить', 'admin_moderate')],
        [Markup.button.callback('🔙 Назад', 'admin_back')]
      ]);

      if (pending.photo_file_id) {
        await ctx.replyWithPhoto(pending.photo_file_id, { caption, ...keyboard });
      } else if (pending.video_file_id) {
        await ctx.replyWithVideo(pending.video_file_id, { caption, ...keyboard });
      }
    } else {
      await ctx.reply('Все анкеты проверены!');
    }
  } catch (error) {
    console.error('Error rejecting:', error);
  }
});

// Изменить канал
bot.action('admin_change_channel', async (ctx) => {
  try {
    if (!ADMIN_IDS.includes(ctx.from.id)) return;
    await ctx.answerCbQuery();

    ctx.session = ctx.session || {};
    ctx.session.awaitingChannel = true;

    await ctx.reply(
      'Отправьте новую ссылку на канал в формате:\nhttps://t.me/username\n\nИли отправьте /cancel для отмены.'
    );
  } catch (error) {
    console.error('Error:', error);
  }
});

// Назад в админ-панель
bot.action('admin_back', async (ctx) => {
  try {
    if (!ADMIN_IDS.includes(ctx.from.id)) return;
    await ctx.answerCbQuery();

    const pendingCount = db.getPendingCount();
    const globalStats = db.getGlobalStats();
    const channelLink = db.getSetting('channel_link') || 'Не установлена';

    const adminText =
      `🔐 Админ-панель\n\n` +
      `📊 Статистика:\n` +
      `• Всего пользователей: ${globalStats.totalUsers}\n` +
      `• Мужчин: ${globalStats.maleUsers}\n` +
      `• Женщин: ${globalStats.femaleUsers}\n` +
      `• Всего оценок: ${globalStats.totalRatings}\n` +
      `• Жалоб: ${globalStats.totalComplaints}\n\n` +
      `📝 На модерации: ${pendingCount}\n` +
      `🔗 Канал: ${channelLink}`;

    const keyboard = Markup.inlineKeyboard([
      [Markup.button.callback(`📝 Модерация (${pendingCount})`, 'admin_moderate')],
      [Markup.button.callback('🔗 Изменить канал', 'admin_change_channel')],
      [Markup.button.callback('🔄 Обновить', 'admin_refresh')],
      [Markup.button.callback('❌ Закрыть', 'admin_close')]
    ]);

    await ctx.reply(adminText, keyboard);
  } catch (error) {
    console.error('Error:', error);
  }
});

// Закрыть админ-панель
bot.action('admin_close', async (ctx) => {
  try {
    await ctx.answerCbQuery('Панель закрыта');
    await ctx.deleteMessage();
  } catch (error) {
    console.error('Error closing admin panel:', error);
  }
});

// ==================== МОДЕРАЦИЯ ЖАЛОБ (из группы) ====================

// ID групп модерации
const MODERATION_GROUP_IDS = [-1003626454458, -5012055512];

// Одобрить новую анкету из группы
bot.action(/reg_approve_(\d+)/, async (ctx) => {
  try {
    const userId = parseInt(ctx.match[1]);

    // Одобряем пользователя
    db.db.prepare('UPDATE users SET is_active = 1, moderation_status = ? WHERE user_id = ?').run('approved', userId);
    db.db.prepare("UPDATE moderation SET status = 'approved' WHERE user_id = ?").run(userId);

    await ctx.answerCbQuery('✅ Анкета одобрена');

    const originalText = ctx.callbackQuery.message?.caption || '';
    try {
      await ctx.editMessageCaption(originalText + '\n\n✅ ОДОБРЕНО');
    } catch (e) {}

    // Уведомляем пользователя
    try {
      await ctx.telegram.sendMessage(userId, '✅ Ваша анкета одобрена! Теперь вы можете оценивать других.');
    } catch (e) {}

    console.log(`User ${userId} approved from moderation group`);
  } catch (error) {
    console.error('Error approving user:', error);
    await ctx.answerCbQuery('Ошибка').catch(() => {});
  }
});

// Отклонить новую анкету из группы
bot.action(/reg_reject_(\d+)/, async (ctx) => {
  try {
    const userId = parseInt(ctx.match[1]);

    // Отклоняем и деактивируем
    db.db.prepare('UPDATE users SET is_active = 0, moderation_status = ? WHERE user_id = ?').run('rejected', userId);
    db.db.prepare("UPDATE moderation SET status = 'rejected' WHERE user_id = ?").run(userId);

    await ctx.answerCbQuery('❌ Анкета отклонена');

    const originalText = ctx.callbackQuery.message?.caption || '';
    try {
      await ctx.editMessageCaption(originalText + '\n\n❌ ОТКЛОНЕНО');
    } catch (e) {}

    // Уведомляем пользователя
    try {
      await ctx.telegram.sendMessage(userId, '❌ Ваша анкета отклонена модератором. Пожалуйста, загрузите корректное фото.');
    } catch (e) {}

    console.log(`User ${userId} rejected from moderation group`);
  } catch (error) {
    console.error('Error rejecting user:', error);
    await ctx.answerCbQuery('Ошибка').catch(() => {});
  }
});

// Забанить пользователя по жалобе
bot.action(/mod_ban_(\d+)/, async (ctx) => {
  try {
    const userId = parseInt(ctx.match[1]);

    // Деактивируем пользователя
    db.db.prepare('UPDATE users SET is_active = 0 WHERE user_id = ?').run(userId);

    await ctx.answerCbQuery('Пользователь забанен');

    // Обновляем сообщение
    const originalText = ctx.callbackQuery.message?.caption || ctx.callbackQuery.message?.text || '';
    const newText = originalText + '\n\n🚫 ЗАБАНЕН';

    try {
      if (ctx.callbackQuery.message?.caption) {
        await ctx.editMessageCaption(newText);
      } else {
        await ctx.editMessageText(newText);
      }
    } catch (e) {
      console.error('Error editing moderation message:', e.message);
    }

    // Уведомляем забаненного пользователя
    try {
      await ctx.telegram.sendMessage(userId,
        '⚠️ Ваша анкета была деактивирована после проверки модератором.\n\n' +
        'Если вы считаете это ошибкой, обратитесь в поддержку.'
      );
    } catch (e) {
      console.error('Could not notify banned user:', e.message);
    }

    console.log(`User ${userId} banned by moderation`);
  } catch (error) {
    console.error('Error banning user:', error);
    await ctx.answerCbQuery('Ошибка при бане').catch(() => {});
  }
});

// Игнорировать жалобу
bot.action(/mod_ignore_(\d+)/, async (ctx) => {
  try {
    const userId = parseInt(ctx.match[1]);

    await ctx.answerCbQuery('Жалоба проигнорирована');

    // Обновляем сообщение
    const originalText = ctx.callbackQuery.message?.caption || ctx.callbackQuery.message?.text || '';
    const newText = originalText + '\n\n✅ ПРОВЕРЕНО - OK';

    try {
      if (ctx.callbackQuery.message?.caption) {
        await ctx.editMessageCaption(newText);
      } else {
        await ctx.editMessageText(newText);
      }
    } catch (e) {
      console.error('Error editing moderation message:', e.message);
    }

    console.log(`Complaint for user ${userId} ignored`);
  } catch (error) {
    console.error('Error ignoring complaint:', error);
    await ctx.answerCbQuery('Ошибка').catch(() => {});
  }
});

// Посмотреть полную анкету пользователя
bot.action(/mod_view_(\d+)/, async (ctx) => {
  try {
    const userId = parseInt(ctx.match[1]);
    await ctx.answerCbQuery();

    const user = db.getUser(userId);
    if (!user) {
      await ctx.reply('Пользователь не найден');
      return;
    }

    const genderText = user.gender === 'male' ? 'Мужской' : 'Женский';
    const prefText = user.preference === 'male' ? 'Мужчины' :
                     user.preference === 'female' ? 'Женщины' : 'Все';

    const stats = db.getUserStats(userId);
    const complaintCount = db.db.prepare(
      'SELECT COUNT(*) as count FROM complaints WHERE to_user_id = ?'
    ).get(userId)?.count || 0;

    const fullInfo = `👤 Полная информация о пользователе\n\n` +
      `🆔 ID: ${userId}\n` +
      `📛 Имя: ${user.name}\n` +
      `👤 Username: @${user.username || 'нет'}\n` +
      `⚧ Пол: ${genderText}\n` +
      `💕 Ищет: ${prefText}\n` +
      `📊 Статус: ${user.is_active ? '✅ Активен' : '❌ Неактивен'}\n\n` +
      `📈 Статистика:\n` +
      `• Средний рейтинг: ${stats.average_rating?.toFixed(1) || '0.0'}/10\n` +
      `• Получено оценок: ${stats.total_ratings_received || 0}\n` +
      `• Поставлено оценок: ${stats.total_ratings_given || 0}\n` +
      `• Всего жалоб: ${complaintCount}\n\n` +
      `📅 Создан: ${user.created_at}\n` +
      `🕐 Активность: ${user.last_activity || 'нет данных'}`;

    const keyboard = Markup.inlineKeyboard([
      [
        Markup.button.callback('🚫 Забанить', `mod_ban_${userId}`),
        Markup.button.callback('✅ OK', `mod_ignore_${userId}`)
      ]
    ]);

    // Отправляем фото с полной информацией
    if (user.photo_file_id && !user.photo_file_id.startsWith('local:')) {
      await ctx.replyWithPhoto(user.photo_file_id, {
        caption: fullInfo,
        ...keyboard
      });
    } else if (user.video_file_id) {
      await ctx.replyWithVideo(user.video_file_id, {
        caption: fullInfo,
        ...keyboard
      });
    } else {
      await ctx.reply(fullInfo, keyboard);
    }
  } catch (error) {
    console.error('Error viewing user:', error);
    await ctx.answerCbQuery('Ошибка').catch(() => {});
  }
});

// Отмена действия (cancel)
bot.action('cancel', async (ctx) => {
  try {
    await ctx.answerCbQuery('Отменено');
    if (ctx.session) {
      ctx.session.awaitingChannel = false;
    }
    await ctx.deleteMessage();
  } catch (error) {
    console.error('Error canceling:', error);
  }
});

// Команда /cancel
bot.command('cancel', async (ctx) => {
  if (ctx.session) {
    ctx.session.awaitingChannel = false;
    ctx.session.addUserMode = false;
  }
  await ctx.reply('Действие отменено.');
});

// Имена для генерации фейковых анкет
const maleNames = [
  'Александр', 'Дмитрий', 'Максим', 'Сергей', 'Андрей', 'Алексей', 'Артём', 'Илья', 'Кирилл', 'Михаил',
  'Иван', 'Егор', 'Никита', 'Владимир', 'Павел', 'Денис', 'Тимофей', 'Роман', 'Константин', 'Даниил'
];

const femaleNames = [
  'Анастасия', 'Мария', 'Дарья', 'Екатерина', 'Анна', 'Алина', 'Виктория', 'Полина', 'Ольга', 'Елена',
  'Ксения', 'Наталья', 'София', 'Юлия', 'Татьяна', 'Ирина', 'Светлана', 'Александра', 'Кристина', 'Вероника'
];

// Команда /adduser - режим добавления фейковых анкет (только админ)
bot.command('adduser', async (ctx) => {
  if (!ADMIN_IDS.includes(ctx.from.id)) {
    return ctx.reply('Нет доступа.');
  }

  ctx.session = ctx.session || {};
  ctx.session.addUserMode = true;

  await ctx.reply(
    '📸 Режим добавления анкет включён!\n\n' +
    'Отправляй фото с подписью:\n' +
    '• "м" или "male" - для мужской анкеты\n' +
    '• "ж" или "female" - для женской анкеты\n\n' +
    'Для выхода отправь /stopadduser'
  );
});

// Команда /stopadduser - выход из режима добавления
bot.command('stopadduser', async (ctx) => {
  if (!ADMIN_IDS.includes(ctx.from.id)) return;

  ctx.session = ctx.session || {};
  ctx.session.addUserMode = false;

  await ctx.reply('Режим добавления анкет выключен.');
});

// Обработчик фото для добавления фейковых анкет (только админ)
bot.on('photo', async (ctx, next) => {
  if (!ADMIN_IDS.includes(ctx.from.id) || !ctx.session?.addUserMode) {
    return next();
  }

  try {
    const caption = (ctx.message.caption || '').toLowerCase().trim();
    let gender = null;

    if (caption === 'м' || caption === 'male' || caption === 'м.' || caption === 'муж') {
      gender = 'male';
    } else if (caption === 'ж' || caption === 'female' || caption === 'ж.' || caption === 'жен') {
      gender = 'female';
    }

    if (!gender) {
      await ctx.reply('❌ Укажи пол в подписи: "м" или "ж"');
      return;
    }

    // Получаем file_id фото
    const photos = ctx.message.photo;
    const photoFileId = photos[photos.length - 1].file_id;

    // Генерируем данные
    const fakeUserId = Math.floor(Math.random() * 900000000) + 100000000;
    const names = gender === 'male' ? maleNames : femaleNames;
    const name = names[Math.floor(Math.random() * names.length)];

    // Создаём пользователя
    db.createUser(fakeUserId, null, name, gender, photoFileId, null, 'all');

    // Сразу активируем (без модерации)
    db.db.prepare('UPDATE users SET is_active = 1 WHERE user_id = ?').run(fakeUserId);
    db.db.prepare('DELETE FROM moderation_queue WHERE user_id = ?').run(fakeUserId);

    const genderEmoji = gender === 'male' ? '👨' : '👩';
    await ctx.reply(`✅ Анкета создана!\n${genderEmoji} ${name}`);

  } catch (error) {
    console.error('Error adding fake user:', error);
    await ctx.reply('❌ Ошибка при создании анкеты');
  }
});

// Обработчик текста для смены канала (только для админа)
bot.on('text', async (ctx, next) => {
  if (ADMIN_IDS.includes(ctx.from.id) && ctx.session?.awaitingChannel) {
    const text = ctx.message.text.trim();

    if (text === '/cancel') {
      ctx.session.awaitingChannel = false;
      await ctx.reply('Отменено.');
      return;
    }

    // Проверяем формат ссылки
    const match = text.match(/https?:\/\/t\.me\/(\w+)/);
    if (!match) {
      await ctx.reply('Неверный формат. Отправьте ссылку в формате https://t.me/username');
      return;
    }

    const username = match[1];
    db.setSetting('channel_link', text);
    db.setSetting('channel_username', username);
    ctx.session.awaitingChannel = false;

    await ctx.reply(`✅ Канал обновлён:\n${text}`);
    return;
  }

  return next();
});

// Обработка ошибок
bot.catch((err, ctx) => {
  console.error('Bot error:', err);
  console.error('Context:', {
    updateType: ctx.updateType,
    userId: ctx.from?.id,
    username: ctx.from?.username,
    chatId: ctx.chat?.id
  });

  // Отправляем сообщение пользователю об ошибке
  ctx.reply(
    'Упс! Что-то пошло не так. 😔\n' +
    'Пожалуйста, попробуйте еще раз или обратитесь к администратору.'
  ).catch(e => console.error('Failed to send error message:', e));
});

// Graceful shutdown
const gracefulShutdown = async (signal) => {
  console.log(`\n${signal} received. Starting graceful shutdown...`);

  try {
    // Останавливаем бота
    console.log('Stopping bot...');
    await bot.stop(signal);

    // Закрываем соединение с базой данных
    console.log('Closing database connection...');
    await db.close();

    console.log('Graceful shutdown completed.');
    process.exit(0);
  } catch (error) {
    console.error('Error during graceful shutdown:', error);
    process.exit(1);
  }
};

// Обработчики сигналов завершения
process.once('SIGINT', () => gracefulShutdown('SIGINT'));
process.once('SIGTERM', () => gracefulShutdown('SIGTERM'));

// Обработка необработанных ошибок
process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});

process.on('uncaughtException', (error) => {
  console.error('Uncaught Exception:', error);
  gracefulShutdown('UNCAUGHT_EXCEPTION');
});

// Запуск бота
const startBot = async () => {
  try {
    // Инициализация базы данных
    console.log('Initializing database...');
    db.init();
    console.log('Database initialized successfully.');

    // Запуск бота
    console.log('Starting bot...');
    await bot.launch();

    console.log('Bot is running!');
    console.log('Bot username:', bot.botInfo?.username);
  } catch (error) {
    console.error('Failed to start bot:', error);
    process.exit(1);
  }
};

// Запускаем бота
startBot();
