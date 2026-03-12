const { Scenes, Markup } = require('telegraf');

// ID групп модерации
const MODERATION_GROUP_IDS = [-1003626454458, -5012055512];

// Списки имен для рандомной генерации
const maleNames = [
  'Александр', 'Дмитрий', 'Максим', 'Сергей', 'Андрей', 'Алексей', 'Артем', 'Илья', 'Кирилл', 'Михаил',
  'Иван', 'Егор', 'Никита', 'Владимир', 'Павел', 'Денис', 'Тимофей', 'Роман', 'Константин', 'Даниил'
];

const femaleNames = [
  'Анастасия', 'Мария', 'Дарья', 'Екатерина', 'Анна', 'Алина', 'Виктория', 'Полина', 'Ольга', 'Елена',
  'Ксения', 'Наталья', 'София', 'Юлия', 'Татьяна', 'Ирина', 'Светлана', 'Александра', 'Кристина', 'Вероника'
];

// Шаг 0: Показ политики конфиденциальности
const welcomeStep = async (ctx) => {
  try {
    if (!ctx.wizard.state) {
      ctx.wizard.state = {};
    }

    // Если это callback от кнопки "Начать"
    if (ctx.callbackQuery) {
      await ctx.answerCbQuery();
      await ctx.reply(
        'Привет! Давай заполним твою анкету\n\nНапиши своё имя в чат',
        Markup.keyboard([['Рандомное имя']]).resize()
      );
      return ctx.wizard.next();
    }

    // Первый вход - показываем политику
    const text = 'Продолжая использование бота, вы подтверждаете, что ознакомились и принимаете ' +
      '[пользовательское соглашение](https://telegra.ph/7-Zaklyuchitelnye-polozheniya-11-30) ' +
      'и [политикой конфиденциальности](https://telegra.ph/POLITIKA-KONFIDENCIALNOSTI-11-30-25)';

    await ctx.reply(text, {
      parse_mode: 'Markdown',
      ...Markup.inlineKeyboard([
        [Markup.button.callback('Начать', 'start_registration')]
      ])
    });
  } catch (error) {
    console.error('Error in welcomeStep:', error);
    await ctx.reply('Произошла ошибка. Попробуйте /start снова.');
  }
};

// Шаг 1: Запрос имени
const nameStep = async (ctx) => {
  try {
    if (!ctx.message || !ctx.message.text) {
      await ctx.reply('Пожалуйста, введите имя текстом или нажмите кнопку "Рандомное имя".');
      return;
    }

    const input = ctx.message.text.trim();

    if (input === 'Рандомное имя') {
      ctx.wizard.state.randomName = true;
      ctx.wizard.state.name = null;
    } else {
      if (input.length < 2 || input.length > 30) {
        await ctx.reply('Имя должно содержать от 2 до 30 символов. Попробуй ещё раз.');
        return;
      }
      ctx.wizard.state.randomName = false;
      ctx.wizard.state.name = input;
    }

    // Переход к выбору пола
    const text = ctx.wizard.state.randomName
      ? 'Окей! Будет рандомное имя'
      : `Отлично, ${ctx.wizard.state.name}!`;

    // Убираем reply keyboard отдельным сообщением
    await ctx.reply(text, Markup.removeKeyboard());

    // Показываем inline keyboard для выбора пола
    await ctx.reply(
      'А теперь выбери свой пол.',
      Markup.inlineKeyboard([
        [Markup.button.callback('Мужчина', 'gender_male')],
        [Markup.button.callback('Женщина', 'gender_female')]
      ])
    );

    return ctx.wizard.next();
  } catch (error) {
    console.error('Error in nameStep:', error);
    await ctx.reply('Произошла ошибка. Попробуйте /start снова.');
  }
};

// Шаг 2: Обработка пола
const genderStep = async (ctx) => {
  try {
    if (!ctx.callbackQuery) {
      await ctx.reply('Пожалуйста, используй кнопки для выбора пола.');
      return;
    }

    const gender = ctx.callbackQuery.data === 'gender_male' ? 'male' : 'female';
    ctx.wizard.state.gender = gender;

    await ctx.answerCbQuery();

    // Если было выбрано рандомное имя, генерируем его сейчас
    if (ctx.wizard.state.randomName) {
      const names = gender === 'male' ? maleNames : femaleNames;
      ctx.wizard.state.name = names[Math.floor(Math.random() * names.length)];
    }

    // Переход к выбору предпочтений
    await ctx.reply(
      'Кого ты хочешь оценивать?',
      Markup.inlineKeyboard([
        [Markup.button.callback('Всех', 'pref_all')],
        [Markup.button.callback('Только парней', 'pref_male')],
        [Markup.button.callback('Только девушек', 'pref_female')]
      ])
    );

    return ctx.wizard.next();
  } catch (error) {
    console.error('Error in genderStep:', error);
    await ctx.reply('Произошла ошибка. Попробуйте /start снова.');
  }
};

// Шаг 3: Обработка предпочтений
const preferenceStep = async (ctx) => {
  try {
    if (!ctx.callbackQuery) {
      await ctx.reply('Пожалуйста, используй кнопки для выбора.');
      return;
    }

    const data = ctx.callbackQuery.data;
    let preference = 'all';
    if (data === 'pref_male') preference = 'male';
    else if (data === 'pref_female') preference = 'female';

    ctx.wizard.state.preference = preference;

    await ctx.answerCbQuery();

    await ctx.reply(
      'Ну и последнее, пришли боту свою фотку или видео\n\nФейковые фотки, гениталии и шок-контент будет моментально заблокирован'
    );

    return ctx.wizard.next();
  } catch (error) {
    console.error('Error in preferenceStep:', error);
    await ctx.reply('Произошла ошибка. Попробуйте /start снова.');
  }
};

// Шаг 4: Загрузка фото/видео и сохранение
const photoStep = async (ctx) => {
  try {
    // Handle button click to open menu
    if (ctx.callbackQuery && ctx.callbackQuery.data === 'open_menu') {
      await ctx.answerCbQuery();
      await ctx.scene.leave();
      return ctx.scene.enter('menu');
    }

    // Handle photo/video upload
    if (!ctx.message) {
      return;
    }

    let photoFileId = null;
    let videoFileId = null;

    if (ctx.message.photo) {
      const photos = ctx.message.photo;
      photoFileId = photos[photos.length - 1].file_id;
    } else if (ctx.message.video) {
      videoFileId = ctx.message.video.file_id;
    } else {
      await ctx.reply('Пожалуйста, пришли фото или видео');
      return;
    }

    // Сохраняем пользователя в БД
    if (!ctx.from?.id) {
      await ctx.reply('Не удалось определить пользователя. Попробуйте /start снова.');
      return ctx.scene.leave();
    }

    const userId = ctx.from.id;
    const username = ctx.from.username || null;
    const { name, gender, preference } = ctx.wizard.state;

    // Валидация данных перед сохранением
    if (!name || !gender) {
      await ctx.reply('Произошла ошибка при регистрации (данные не заполнены). Пожалуйста, начните заново: /start');
      return ctx.scene.leave();
    }

    if (!['male', 'female'].includes(gender)) {
      await ctx.reply('Некорректный пол. Пожалуйста, начните заново: /start');
      return ctx.scene.leave();
    }

    // Проверка на дубликат
    const existingUser = ctx.db.getUser(userId);
    if (existingUser) {
      await ctx.reply('Вы уже зарегистрированы! Открываю меню...');
      await ctx.scene.leave();
      return ctx.scene.enter('menu');
    }

    try {
      ctx.db.createUser(userId, username, name, gender, photoFileId, videoFileId, preference || 'all');

      // Добавляем в очередь модерации
      ctx.db.addToModeration(userId);

      // Отправляем в группы модерации
      const genderText = gender === 'male' ? 'Мужской' : 'Женский';
      const moderationCaption = `📝 НОВАЯ АНКЕТА\n\n` +
        `🆔 ID: ${userId}\n` +
        `📛 Имя: ${name}\n` +
        `👤 Username: @${username || 'нет'}\n` +
        `⚧ Пол: ${genderText}`;

      const moderationKeyboard = Markup.inlineKeyboard([
        [
          Markup.button.callback('✅ Одобрить', `reg_approve_${userId}`),
          Markup.button.callback('❌ Отклонить', `reg_reject_${userId}`)
        ]
      ]);

      for (const groupId of MODERATION_GROUP_IDS) {
        try {
          if (photoFileId) {
            await ctx.telegram.sendPhoto(groupId, photoFileId, {
              caption: moderationCaption,
              ...moderationKeyboard
            });
          } else if (videoFileId) {
            await ctx.telegram.sendVideo(groupId, videoFileId, {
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

      await ctx.reply(
        'Ути господи, какая ты хорошенькая ❤️\n\n' +
        'Советы по использованию бота 💡\n' +
        '— Чем чаще вы оцениваете, тем чаще бот показывает вашу анкету другим пользователям.\n' +
        '— Вы можете жаловаться на анкеты, которые нарушают правила.\n' +
        '— В настройках профиля вы можете удалить все ваши оценки, чтобы начать статистику с чистого листа.',
        Markup.inlineKeyboard([
          [Markup.button.callback('Открыть меню', 'open_menu')]
        ])
      );

      // FIXED: Don't call next() - stay on this step to handle button click
    } catch (dbError) {
      console.error('Database error:', dbError);
      await ctx.reply('Произошла ошибка при регистрации. Попробуйте позже.');
      return ctx.scene.leave();
    }
  } catch (error) {
    console.error('Error in photoStep:', error);
    await ctx.reply('Произошла ошибка. Попробуйте /start снова.');
  }
};

// Создание сцены (FIXED: removed unused finalStep)
const registrationScene = new Scenes.WizardScene(
  'registration',
  welcomeStep,
  nameStep,
  genderStep,
  preferenceStep,
  photoStep
);

// Обработчики действий (FIXED: added error handling)
registrationScene.action('start_registration', async (ctx) => {
  try {
    return ctx.wizard.steps[ctx.wizard.cursor](ctx);
  } catch (error) {
    console.error('Error in start_registration action:', error);
    await ctx.reply('Произошла ошибка. Попробуйте /start снова.');
    return ctx.scene.leave();
  }
});

registrationScene.action(/gender_.*/, async (ctx) => {
  try {
    return ctx.wizard.steps[ctx.wizard.cursor](ctx);
  } catch (error) {
    console.error('Error in gender action:', error);
    await ctx.reply('Произошла ошибка. Попробуйте /start снова.');
    return ctx.scene.leave();
  }
});

registrationScene.action(/pref_.*/, async (ctx) => {
  try {
    return ctx.wizard.steps[ctx.wizard.cursor](ctx);
  } catch (error) {
    console.error('Error in preference action:', error);
    await ctx.reply('Произошла ошибка. Попробуйте /start снова.');
    return ctx.scene.leave();
  }
});

registrationScene.action('open_menu', async (ctx) => {
  try {
    return ctx.wizard.steps[ctx.wizard.cursor](ctx);
  } catch (error) {
    console.error('Error opening menu:', error);
    await ctx.reply('Произошла ошибка при переходе в меню.');
    return ctx.scene.leave();
  }
});

module.exports = registrationScene;
