const { Scenes, Markup } = require('telegraf');
const fs = require('fs');
const path = require('path');

// ID групп модерации (с минусом для групп)
const MODERATION_GROUP_IDS = [-1003626454458, -5012055512];

const profileViewScene = new Scenes.BaseScene('profileView');

// Показать случайную анкету
async function showProfile(ctx) {
  try {
    const currentUserId = ctx.from.id;

    // Получаем данные пользователя (без кэширования для избежания race conditions)
    const currentUser = ctx.db.getUser(currentUserId);

    if (!currentUser) {
      await ctx.reply('Ваш профиль не найден. Пожалуйста, зарегистрируйтесь.');
      return ctx.scene.leave();
    }

    // Используем предпочтения пользователя
    const preference = currentUser.preference || 'all';

    // Получаем случайного пользователя
    let randomUser;
    try {
      randomUser = ctx.db.getRandomUser(currentUserId, preference);
    } catch (dbError) {
      console.error('Error getting random user:', dbError);
      await ctx.reply('Ошибка загрузки анкет. Попробуйте позже.');
      return ctx.scene.leave();
    }

    if (!randomUser) {
      await ctx.reply(
        'Анкеты закончились, попробуй позже',
        Markup.inlineKeyboard([[Markup.button.callback('Назад в меню', 'back_to_menu')]])
      );
      return;
    }

    // Сохраняем ID просматриваемого пользователя
    ctx.session.viewingUserId = randomUser.user_id;

    const genderText = randomUser.gender === 'male' ? 'Мужской' : 'Женский';

    // Формируем caption
    let remaining = 0;
    try {
      remaining = ctx.db.getRatingsUntilActivation(currentUserId);
    } catch (e) {
      console.error('Error getting ratings count:', e);
    }

    let caption = `${randomUser.name}, ${genderText}`;
    if (remaining > 0) {
      caption += `\n\nДо активации анкеты: ${remaining} оценок`;
    }

    // Кнопки под анкетой
    const keyboard = Markup.inlineKeyboard([
      [
        Markup.button.callback('Жалоба', 'complaint'),
        Markup.button.callback('Меню', 'back_to_menu')
      ]
    ]);

    // Отправляем фото или видео
    try {
      if (randomUser.photo_file_id) {
        // Проверяем - это локальный файл или file_id от Telegram
        if (randomUser.photo_file_id.startsWith('local:')) {
          const localPath = randomUser.photo_file_id.replace('local:', '');
          if (fs.existsSync(localPath)) {
            await ctx.replyWithPhoto({ source: fs.createReadStream(localPath) }, {
              caption: caption,
              ...keyboard
            });
          } else {
            console.error('Local photo not found:', localPath);
            await ctx.reply(caption, keyboard);
          }
        } else {
          await ctx.replyWithPhoto(randomUser.photo_file_id, {
            caption: caption,
            ...keyboard
          });
        }
      } else if (randomUser.video_file_id) {
        await ctx.replyWithVideo(randomUser.video_file_id, {
          caption: caption,
          ...keyboard
        });
      } else {
        await ctx.reply(caption, keyboard);
      }
    } catch (mediaError) {
      console.error('Error sending media:', mediaError);
      // Fallback - отправляем текст без медиа
      await ctx.reply(caption + '\n\n⚠️ Медиа недоступно', keyboard);
    }
  } catch (error) {
    console.error('Error showing profile:', error);
    await ctx.reply('Произошла ошибка. Попробуйте позже.').catch(() => {});
    return ctx.scene.leave();
  }
}

// Reply keyboard с оценками
const ratingKeyboard = Markup.keyboard([
  ['1', '2', '3', '4', '5'],
  ['6', '7', '8', '9', '10']
]).resize();

// Вход в сцену
profileViewScene.enter(async (ctx) => {
  if (!ctx.session) {
    ctx.session = {};
  }

  // Инициализируем флаги для защиты от race conditions
  ctx.session.isProcessingRating = false;
  ctx.session.isProcessingComplaint = false;

  // Показываем клавиатуру с оценками
  await ctx.reply('Оцени анкету от 1 до 10', ratingKeyboard);

  await showProfile(ctx);
});

// Очистка при выходе
profileViewScene.leave(async (ctx) => {
  if (ctx.session) {
    delete ctx.session.viewingUserId;
    delete ctx.session.currentUser;
    delete ctx.session.isProcessingRating;
    delete ctx.session.isProcessingComplaint;
  }
  // Убираем клавиатуру при выходе (без текста)
  try {
    await ctx.reply('\u200B', Markup.removeKeyboard());
  } catch (e) {}
});

// Обработчик текстовых сообщений (оценки 1-10)
profileViewScene.on('text', async (ctx) => {
  // Защита от race conditions - блокируем параллельные обработки
  if (ctx.session?.isProcessingRating) {
    return; // Игнорируем если уже обрабатываем
  }

  ctx.session.isProcessingRating = true;

  try {
    const text = ctx.message.text.trim();
    const rating = parseInt(text, 10);

    // Проверяем, что это число от 1 до 10
    if (isNaN(rating) || rating < 1 || rating > 10) {
      await ctx.reply('Отправь число от 1 до 10');
      return;
    }

    const fromUserId = ctx.from.id;
    const toUserId = ctx.session?.viewingUserId;

    if (!toUserId) {
      await ctx.reply('Анкета не загружена. Загружаю новую...');
      await showProfile(ctx);
      return;
    }

    // Сразу очищаем viewingUserId чтобы избежать двойной оценки
    const targetUserId = toUserId;
    ctx.session.viewingUserId = null;

    // Сохраняем оценку
    try {
      ctx.db.addRating(fromUserId, targetUserId, rating);
    } catch (dbError) {
      console.error('Database error adding rating:', dbError);
      await ctx.reply('Ошибка при сохранении оценки. Попробуйте снова.');
      await showProfile(ctx);
      return;
    }

    // Проверяем антинакрутку
    const isSuspicious = ctx.db.checkSuspiciousRatings(fromUserId, 5);
    if (isSuspicious) {
      await ctx.reply(
        'Обнаружена череда однотипных оценок!\n' +
        'Оценивайте честно, иначе анкета будет приостановлена.'
      );
    }

    // Показываем следующую анкету
    await showProfile(ctx);

  } catch (error) {
    console.error('Error handling rating:', error);
    await ctx.reply('Ошибка при сохранении оценки');
  } finally {
    // Всегда снимаем блокировку
    if (ctx.session) {
      ctx.session.isProcessingRating = false;
    }
  }
});

// Обработчик жалобы
profileViewScene.action('complaint', async (ctx) => {
  // Защита от повторных нажатий
  if (ctx.session?.isProcessingComplaint) {
    await ctx.answerCbQuery('Обработка...');
    return;
  }

  ctx.session.isProcessingComplaint = true;

  try {
    const fromUserId = ctx.from.id;
    const toUserId = ctx.session?.viewingUserId;

    if (!toUserId) {
      await ctx.answerCbQuery('Анкета не загружена');
      return;
    }

    // Сразу очищаем viewingUserId
    const targetUserId = toUserId;
    ctx.session.viewingUserId = null;

    // Получаем данные о пользователе, на которого жалуются
    const reportedUser = ctx.db.getUser(targetUserId);
    const reporterUser = ctx.db.getUser(fromUserId);

    // Сохраняем жалобу
    try {
      ctx.db.addComplaint(fromUserId, targetUserId);
    } catch (e) {
      console.error('Error adding complaint:', e);
    }

    // Отправляем уведомление в группу модерации
    try {
      const complaintCount = ctx.db.db.prepare(
        'SELECT COUNT(*) as count FROM complaints WHERE to_user_id = ?'
      ).get(targetUserId)?.count || 0;

      const genderText = reportedUser?.gender === 'male' ? 'Мужской' : 'Женский';
      const reporterName = reporterUser?.username ? `@${reporterUser.username}` : reporterUser?.name || fromUserId;
      const reportedName = reportedUser?.username ? `@${reportedUser.username}` : reportedUser?.name || targetUserId;

      const moderationCaption = `⚠️ ЖАЛОБА #${complaintCount}\n\n` +
        `👤 На кого: ${reportedName}\n` +
        `🆔 ID: ${targetUserId}\n` +
        `📛 Имя: ${reportedUser?.name || 'Не указано'}\n` +
        `⚧ Пол: ${genderText}\n` +
        `📊 Всего жалоб: ${complaintCount}\n\n` +
        `👮 От кого жалоба: ${reporterName}\n` +
        `🆔 ID жалобщика: ${fromUserId}`;

      const moderationKeyboard = Markup.inlineKeyboard([
        [
          Markup.button.callback('🚫 Забанить', `mod_ban_${targetUserId}`),
          Markup.button.callback('✅ Игнорировать', `mod_ignore_${targetUserId}`)
        ],
        [
          Markup.button.callback('👁 Посмотреть анкету', `mod_view_${targetUserId}`)
        ]
      ]);

      // Отправляем фото или видео во все группы модерации
      for (const groupId of MODERATION_GROUP_IDS) {
        try {
          if (reportedUser?.photo_file_id && !reportedUser.photo_file_id.startsWith('local:')) {
            await ctx.telegram.sendPhoto(groupId, reportedUser.photo_file_id, {
              caption: moderationCaption,
              ...moderationKeyboard
            });
          } else if (reportedUser?.video_file_id) {
            await ctx.telegram.sendVideo(groupId, reportedUser.video_file_id, {
              caption: moderationCaption,
              ...moderationKeyboard
            });
          } else {
            await ctx.telegram.sendMessage(groupId, moderationCaption, moderationKeyboard);
          }
        } catch (e) {
          console.error(`Error sending to moderation group ${groupId}:`, e.message);
        }
      }

      console.log(`Complaint sent to moderation group: ${fromUserId} -> ${targetUserId}`);
    } catch (modError) {
      console.error('Error sending to moderation group:', modError.message);
      // Не прерываем процесс если не удалось отправить в группу
    }

    await ctx.answerCbQuery('Жалоба отправлена');

    // Показываем следующую анкету
    await showProfile(ctx);

  } catch (error) {
    console.error('Error handling complaint:', error);
    await ctx.answerCbQuery('Ошибка').catch(() => {});
  } finally {
    if (ctx.session) {
      ctx.session.isProcessingComplaint = false;
    }
  }
});

// Обработчик кнопки "Меню"
profileViewScene.action('back_to_menu', async (ctx) => {
  try {
    await ctx.answerCbQuery();
  } catch (e) {}

  try {
    await ctx.scene.leave();
    return await ctx.scene.enter('menu');
  } catch (error) {
    console.error('Error entering menu:', error);
    await ctx.reply('Ошибка. Попробуйте /start').catch(() => {});
  }
});

module.exports = profileViewScene;
