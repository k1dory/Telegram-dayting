const { Scenes, Markup } = require('telegraf');

const chatScene = new Scenes.BaseScene('chat');

// Вход в сцену - показываем список пользователей с взаимными лайками
chatScene.enter(async (ctx) => {
  try {
    const userId = ctx.from.id;
    const mutualLikes = ctx.db.getMutualLikes(userId);

    if (!mutualLikes || mutualLikes.length === 0) {
      await ctx.reply(
        'У вас пока нет взаимных лайков для начала общения.',
        Markup.inlineKeyboard([
          [Markup.button.callback('🏠 В главное меню', 'main_menu')]
        ])
      );
      return;
    }

    // Формируем список пользователей с кнопками
    const buttons = mutualLikes.map(user => [
      Markup.button.callback(
        `💬 ${user.name || 'Пользователь'}`,
        `chat_with_${user.user_id}`
      )
    ]);

    buttons.push([Markup.button.callback('🏠 В главное меню', 'main_menu')]);

    await ctx.reply(
      '💬 *Ваши чаты*\n\nВыберите пользователя для общения:',
      {
        parse_mode: 'Markdown',
        ...Markup.inlineKeyboard(buttons)
      }
    );
  } catch (error) {
    console.error('Error in chat scene enter:', error);
    await ctx.reply('Произошла ошибка при загрузке списка чатов.');
  }
});

// Обработка выбора пользователя для чата
chatScene.action(/^chat_with_(\d+)$/, async (ctx) => {
  try {
    await ctx.answerCbQuery();

    const chatWithUserId = parseInt(ctx.match[1]);
    const currentUserId = ctx.from.id;

    // Сохраняем ID собеседника в сессии
    ctx.session.chatWith = chatWithUserId;

    // Получаем информацию о собеседнике
    const chatWithUser = ctx.db.getUser(chatWithUserId);

    if (!chatWithUser) {
      await ctx.reply('Пользователь не найден.');
      return;
    }

    // Получаем последние сообщения
    const messages = ctx.db.getMessages(currentUserId, chatWithUserId, 10);

    // Формируем историю сообщений
    let messageHistory = '';
    if (messages && messages.length > 0) {
      messageHistory = '\n\n📜 *Последние сообщения:*\n\n';
      // Сообщения приходят в обратном порядке (DESC), поэтому переворачиваем
      messages.reverse().forEach(msg => {
        const isMyMessage = msg.from_user_id === currentUserId;
        const sender = isMyMessage ? 'Вы' : chatWithUser.name || 'Собеседник';
        const date = new Date(msg.created_at).toLocaleString('ru-RU', {
          day: '2-digit',
          month: '2-digit',
          hour: '2-digit',
          minute: '2-digit'
        });

        if (msg.message_type === 'text') {
          messageHistory += `*${sender}* (${date}):\n${msg.message_text}\n\n`;
        } else if (msg.message_type === 'photo') {
          messageHistory += `*${sender}* (${date}):\n📷 Фото\n\n`;
        } else if (msg.message_type === 'video') {
          messageHistory += `*${sender}* (${date}):\n🎥 Видео\n\n`;
        }
      });
    } else {
      messageHistory = '\n\nИстория сообщений пуста. Начните общение!';
    }

    // Отмечаем сообщения как прочитанные
    ctx.db.markMessagesAsRead(chatWithUserId, currentUserId);

    await ctx.editMessageText(
      `💬 *Чат с ${chatWithUser.name || 'пользователем'}*${messageHistory}\n\n` +
      `Отправьте текст, фото или видео для общения.`,
      {
        parse_mode: 'Markdown',
        ...Markup.inlineKeyboard([
          [Markup.button.callback('📝 Назад к списку чатов', 'back_to_chat_list')],
          [Markup.button.callback('🏠 В главное меню', 'main_menu')]
        ])
      }
    );
  } catch (error) {
    console.error('Error selecting chat user:', error);
    await ctx.reply('Произошла ошибка при открытии чата.');
  }
});

// Кнопка "Назад к списку чатов"
chatScene.action('back_to_chat_list', async (ctx) => {
  try {
    await ctx.answerCbQuery();

    // Сбрасываем активный чат
    ctx.session.chatWith = null;

    const userId = ctx.from.id;
    const mutualLikes = ctx.db.getMutualLikes(userId);

    if (!mutualLikes || mutualLikes.length === 0) {
      await ctx.editMessageText(
        'У вас пока нет взаимных лайков для начала общения.',
        Markup.inlineKeyboard([
          [Markup.button.callback('🏠 В главное меню', 'main_menu')]
        ])
      );
      return;
    }

    const buttons = mutualLikes.map(user => [
      Markup.button.callback(
        `💬 ${user.name || 'Пользователь'}`,
        `chat_with_${user.user_id}`
      )
    ]);

    buttons.push([Markup.button.callback('🏠 В главное меню', 'main_menu')]);

    await ctx.editMessageText(
      '💬 *Ваши чаты*\n\nВыберите пользователя для общения:',
      {
        parse_mode: 'Markdown',
        ...Markup.inlineKeyboard(buttons)
      }
    );
  } catch (error) {
    console.error('Error returning to chat list:', error);
    await ctx.reply('Произошла ошибка при возврате к списку чатов.');
  }
});

// Кнопка "В главное меню"
chatScene.action('main_menu', async (ctx) => {
  try {
    await ctx.answerCbQuery();
    ctx.session.chatWith = null;
    await ctx.scene.enter('menu');
  } catch (error) {
    console.error('Error returning to main menu:', error);
    await ctx.reply('Произошла ошибка при возврате в главное меню.');
  }
});

// Обработка текстовых сообщений
chatScene.on('text', async (ctx) => {
  try {
    const chatWithUserId = ctx.session.chatWith;

    if (!chatWithUserId) {
      await ctx.reply(
        'Сначала выберите пользователя для общения.',
        Markup.inlineKeyboard([
          [Markup.button.callback('📝 Назад к списку чатов', 'back_to_chat_list')],
          [Markup.button.callback('🏠 В главное меню', 'main_menu')]
        ])
      );
      return;
    }

    const currentUserId = ctx.from.id;
    const messageText = ctx.message.text;

    // Сохраняем сообщение в базу данных
    ctx.db.addMessage(currentUserId, chatWithUserId, messageText, 'text');

    // Получаем информацию о собеседнике
    const chatWithUser = ctx.db.getUser(chatWithUserId);
    const senderName = ctx.from.first_name || 'Пользователь';

    // Отправляем сообщение собеседнику
    try {
      await ctx.telegram.sendMessage(
        chatWithUserId,
        `💌 *Новое сообщение от ${senderName}:*\n\n${messageText}`,
        {
          parse_mode: 'Markdown',
          ...Markup.inlineKeyboard([
            [Markup.button.callback('💬 Ответить', `chat_with_${currentUserId}`)]
          ])
        }
      );
    } catch (sendError) {
      console.error('Error sending message to recipient:', sendError);
    }

    // Подтверждение отправки
    await ctx.reply(
      '✅ Сообщение отправлено!',
      Markup.inlineKeyboard([
        [Markup.button.callback('📝 Назад к списку чатов', 'back_to_chat_list')],
        [Markup.button.callback('🏠 В главное меню', 'main_menu')]
      ])
    );
  } catch (error) {
    console.error('Error handling text message:', error);
    await ctx.reply('Произошла ошибка при отправке сообщения.');
  }
});

// Обработка фото
chatScene.on('photo', async (ctx) => {
  try {
    const chatWithUserId = ctx.session.chatWith;

    if (!chatWithUserId) {
      await ctx.reply(
        'Сначала выберите пользователя для общения.',
        Markup.inlineKeyboard([
          [Markup.button.callback('📝 Назад к списку чатов', 'back_to_chat_list')],
          [Markup.button.callback('🏠 В главное меню', 'main_menu')]
        ])
      );
      return;
    }

    const currentUserId = ctx.from.id;
    const photo = ctx.message.photo[ctx.message.photo.length - 1];
    const photoFileId = photo.file_id;
    const caption = ctx.message.caption || '';

    // Сохраняем сообщение в базу данных
    ctx.db.addMessage(currentUserId, chatWithUserId, caption, 'photo', photoFileId);

    // Получаем информацию о собеседнике
    const senderName = ctx.from.first_name || 'Пользователь';

    // Отправляем фото собеседнику
    try {
      await ctx.telegram.sendPhoto(
        chatWithUserId,
        photoFileId,
        {
          caption: `💌 *Новое фото от ${senderName}*${caption ? ':\n\n' + caption : ''}`,
          parse_mode: 'Markdown',
          ...Markup.inlineKeyboard([
            [Markup.button.callback('💬 Ответить', `chat_with_${currentUserId}`)]
          ])
        }
      );
    } catch (sendError) {
      console.error('Error sending photo to recipient:', sendError);
    }

    // Подтверждение отправки
    await ctx.reply(
      '✅ Фото отправлено!',
      Markup.inlineKeyboard([
        [Markup.button.callback('📝 Назад к списку чатов', 'back_to_chat_list')],
        [Markup.button.callback('🏠 В главное меню', 'main_menu')]
      ])
    );
  } catch (error) {
    console.error('Error handling photo message:', error);
    await ctx.reply('Произошла ошибка при отправке фото.');
  }
});

// Обработка видео
chatScene.on('video', async (ctx) => {
  try {
    const chatWithUserId = ctx.session.chatWith;

    if (!chatWithUserId) {
      await ctx.reply(
        'Сначала выберите пользователя для общения.',
        Markup.inlineKeyboard([
          [Markup.button.callback('📝 Назад к списку чатов', 'back_to_chat_list')],
          [Markup.button.callback('🏠 В главное меню', 'main_menu')]
        ])
      );
      return;
    }

    const currentUserId = ctx.from.id;
    const video = ctx.message.video;
    const videoFileId = video.file_id;
    const caption = ctx.message.caption || '';

    // Сохраняем сообщение в базу данных
    ctx.db.addMessage(currentUserId, chatWithUserId, caption, 'video', videoFileId);

    // Получаем информацию о собеседнике
    const senderName = ctx.from.first_name || 'Пользователь';

    // Отправляем видео собеседнику
    try {
      await ctx.telegram.sendVideo(
        chatWithUserId,
        videoFileId,
        {
          caption: `💌 *Новое видео от ${senderName}*${caption ? ':\n\n' + caption : ''}`,
          parse_mode: 'Markdown',
          ...Markup.inlineKeyboard([
            [Markup.button.callback('💬 Ответить', `chat_with_${currentUserId}`)]
          ])
        }
      );
    } catch (sendError) {
      console.error('Error sending video to recipient:', sendError);
    }

    // Подтверждение отправки
    await ctx.reply(
      '✅ Видео отправлено!',
      Markup.inlineKeyboard([
        [Markup.button.callback('📝 Назад к списку чатов', 'back_to_chat_list')],
        [Markup.button.callback('🏠 В главное меню', 'main_menu')]
      ])
    );
  } catch (error) {
    console.error('Error handling video message:', error);
    await ctx.reply('Произошла ошибка при отправке видео.');
  }
});

module.exports = chatScene;
