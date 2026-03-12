const { Scenes, Markup } = require('telegraf');

const menuScene = new Scenes.BaseScene('menu');

// Вход в сцену
menuScene.enter(async (ctx) => {
  // Проверка наличия необходимых объектов
  if (!ctx.db || typeof ctx.db.getUser !== 'function') {
    console.error('Database not initialized in menu scene');
    await ctx.reply('Сервис временно недоступен. Попробуйте позже.').catch(() => {});
    return;
  }

  if (!ctx.from?.id) {
    console.error('ctx.from.id is undefined in menu scene');
    await ctx.reply('Не удалось определить пользователя.').catch(() => {});
    return;
  }

  // Проверяем, зарегистрирован ли пользователь
  let user;
  try {
    user = ctx.db.getUser(ctx.from.id);
  } catch (dbError) {
    console.error('Database error in menu.enter:', dbError);
    await ctx.reply('Ошибка базы данных. Попробуйте позже.').catch(() => {});
    return;
  }

  if (!user) {
    await ctx.reply('Ваша анкета не найдена. Пожалуйста, зарегистрируйтесь.');
    return ctx.scene.enter('registration');
  }

  const menuText = `Оценивайте внешность и узнайте мнение о себе.

Перед тем как анкета начнет появляться у других пользователей необходимо поставить 10 оценок

Оценивайте фотографии честно и ответственно. Череда однотипных баллов приведет к временной приостановке вашей анкеты и обнулению прогресса оценки для защиты объективности.`;

  const keyboard = Markup.inlineKeyboard([
    [Markup.button.callback('Оценить анкеты', 'rate_profiles')],
    [Markup.button.callback('Профиль', 'view_profile')],
    [Markup.button.callback('Правила', 'show_rules')]
  ]);

  await ctx.reply(menuText, keyboard);
});

// Обработчик кнопки "Оценить анкеты"
menuScene.action('rate_profiles', async (ctx) => {
  try {
    await ctx.answerCbQuery().catch(() => {});
    await ctx.scene.enter('profileView');
  } catch (error) {
    console.error('Error entering profileView:', error);
    await ctx.reply('Произошла ошибка. Попробуйте /menu').catch(() => {});
  }
});

// Обработчик кнопки "Профиль"
menuScene.action('view_profile', async (ctx) => {
  try {
    await ctx.answerCbQuery().catch(() => {});
    await ctx.scene.enter('profile');
  } catch (error) {
    console.error('Error entering profile:', error);
    await ctx.reply('Произошла ошибка. Попробуйте /menu').catch(() => {});
  }
});

// Обработчик кнопки "Правила"
menuScene.action('show_rules', async (ctx) => {
  await ctx.answerCbQuery().catch(() => {});

  const rulesText = `— Чем чаще вы оцениваете, тем чаще бот показывает вашу анкету другим пользователям.
— Вы можете жаловаться на анкеты, которые нарушают правила.
— Оценивайте фотографии честно и ответственно. Череда однотипных баллов приведет к временной приостановке вашей анкеты и обнулению прогресса оценки для защиты объективности.`;

  const keyboard = Markup.inlineKeyboard([
    [Markup.button.callback('Назад в меню', 'back_to_menu')]
  ]);

  try {
    await ctx.editMessageText(rulesText, keyboard);
  } catch (error) {
    // Если не удалось отредактировать - отправляем новое сообщение
    console.error('Error editing message:', error.message);
    await ctx.reply(rulesText, keyboard);
  }
});

// Обработчик кнопки "Назад в меню"
menuScene.action('back_to_menu', async (ctx) => {
  await ctx.answerCbQuery().catch(() => {});
  await ctx.scene.reenter();
});

module.exports = menuScene;
