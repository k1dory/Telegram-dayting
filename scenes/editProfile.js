const { Scenes, Markup } = require('telegraf');

// Форматирование данных профиля для отображения
function formatProfileInfo(user) {
  const genderText = user.gender === 'male' ? 'Мужчина' : 'Женщина';
  const mediaText = user.photo_file_id ? 'Фото' : user.video_file_id ? 'Видео' : 'Не загружено';

  return `👤 Твой профиль:\n\n` +
         `Имя: ${user.name}\n` +
         `Пол: ${genderText}\n` +
         `Медиа: ${mediaText}`;
}

// Главное меню редактирования профиля
function getEditProfileKeyboard() {
  return Markup.inlineKeyboard([
    [Markup.button.callback('✏️ Изменить имя', 'edit_name')],
    [Markup.button.callback('👥 Изменить пол', 'edit_gender')],
    [Markup.button.callback('📷 Изменить фото/видео', 'edit_photo')],
    [Markup.button.callback('🏠 Назад в меню', 'back_to_menu')]
  ]);
}

// Шаг 0: Показ текущего профиля и меню редактирования
const showProfileStep = async (ctx) => {
  try {
    // Инициализируем состояние wizard
    if (!ctx.wizard.state) {
      ctx.wizard.state = {};
    }

    const userId = ctx.from.id;
    const user = ctx.db.getUser(userId);

    if (!user) {
      await ctx.reply('Профиль не найден. Пожалуйста, пройдите регистрацию через /start');
      return ctx.scene.leave();
    }

    // Сохраняем информацию о пользователе в состояние
    ctx.wizard.state.user = user;
    ctx.wizard.state.editMode = null;

    // Отправляем фото/видео профиля
    if (user.photo_file_id) {
      await ctx.replyWithPhoto(user.photo_file_id, {
        caption: formatProfileInfo(user),
        ...getEditProfileKeyboard()
      });
    } else if (user.video_file_id) {
      await ctx.replyWithVideo(user.video_file_id, {
        caption: formatProfileInfo(user),
        ...getEditProfileKeyboard()
      });
    } else {
      await ctx.reply(
        formatProfileInfo(user),
        getEditProfileKeyboard()
      );
    }

    return ctx.wizard.next();
  } catch (error) {
    console.error('Error in showProfileStep:', error);
    await ctx.reply('Произошла ошибка при загрузке профиля.');
    return ctx.scene.leave();
  }
};

// Шаг 1: Обработка выбора действия и ввода данных
const handleActionStep = async (ctx) => {
  try {
    // Обработка callback от inline кнопок
    if (ctx.callbackQuery) {
      const action = ctx.callbackQuery.data;

      await ctx.answerCbQuery();

      // Назад в меню
      if (action === 'back_to_menu') {
        await ctx.editMessageCaption(
          'Возвращаемся в главное меню...',
          Markup.inlineKeyboard([])
        ).catch(() => {
          ctx.reply('Возвращаемся в главное меню...');
        });

        // Показываем главное меню
        await ctx.reply(
          'Выбери действие:',
          Markup.keyboard([
            ['🔍 Смотреть анкеты', '💬 Мои чаты'],
            ['👤 Моя анкета', '⚙️ Настройки']
          ]).resize()
        );

        return ctx.scene.leave();
      }

      // Изменить имя
      if (action === 'edit_name') {
        ctx.wizard.state.editMode = 'name';

        await ctx.editMessageCaption(
          'Введи новое имя (от 2 до 30 символов):',
          Markup.inlineKeyboard([
            [Markup.button.callback('❌ Отмена', 'cancel_edit')]
          ])
        ).catch(() => {
          ctx.reply(
            'Введи новое имя (от 2 до 30 символов):',
            Markup.inlineKeyboard([
              [Markup.button.callback('❌ Отмена', 'cancel_edit')]
            ])
          );
        });

        return;
      }

      // Изменить пол
      if (action === 'edit_gender') {
        ctx.wizard.state.editMode = 'gender';

        await ctx.editMessageCaption(
          'Выбери новый пол:',
          Markup.inlineKeyboard([
            [
              Markup.button.callback('Мужчина', 'gender_male'),
              Markup.button.callback('Женщина', 'gender_female')
            ],
            [Markup.button.callback('❌ Отмена', 'cancel_edit')]
          ])
        ).catch(() => {
          ctx.reply(
            'Выбери новый пол:',
            Markup.inlineKeyboard([
              [
                Markup.button.callback('Мужчина', 'gender_male'),
                Markup.button.callback('Женщина', 'gender_female')
              ],
              [Markup.button.callback('❌ Отмена', 'cancel_edit')]
            ])
          );
        });

        return;
      }

      // Изменить фото/видео
      if (action === 'edit_photo') {
        ctx.wizard.state.editMode = 'photo';

        await ctx.editMessageCaption(
          'Отправь новое фото или видео для анкеты:',
          Markup.inlineKeyboard([
            [Markup.button.callback('❌ Отмена', 'cancel_edit')]
          ])
        ).catch(() => {
          ctx.reply(
            'Отправь новое фото или видео для анкеты:',
            Markup.inlineKeyboard([
              [Markup.button.callback('❌ Отмена', 'cancel_edit')]
            ])
          );
        });

        return;
      }

      // Обработка выбора пола
      if (action === 'gender_male' || action === 'gender_female') {
        if (ctx.wizard.state.editMode !== 'gender') {
          await ctx.answerCbQuery('Сначала выбери "Изменить пол"');
          return;
        }

        const newGender = action === 'gender_male' ? 'male' : 'female';
        const userId = ctx.from.id;

        try {
          ctx.db.updateUserGender(userId, newGender);

          const genderText = newGender === 'male' ? 'Мужчина' : 'Женщина';

          await ctx.editMessageCaption(
            `✅ Пол успешно изменен на: ${genderText}`,
            Markup.inlineKeyboard([])
          ).catch(() => {
            ctx.reply(`✅ Пол успешно изменен на: ${genderText}`);
          });

          // Обновляем данные пользователя
          ctx.wizard.state.user = ctx.db.getUser(userId);

          // Возвращаемся к показу профиля через 2 секунды
          setTimeout(async () => {
            return ctx.scene.reenter();
          }, 2000);

        } catch (error) {
          console.error('Error updating gender:', error);
          await ctx.reply('Произошла ошибка при обновлении пола.');
        }

        return;
      }

      // Отмена редактирования
      if (action === 'cancel_edit') {
        ctx.wizard.state.editMode = null;
        await ctx.reply('Редактирование отменено.');
        return ctx.scene.reenter();
      }
    }

    // Обработка текстового сообщения (изменение имени)
    if (ctx.message?.text && ctx.wizard.state.editMode === 'name') {
      const newName = ctx.message.text.trim();

      // Валидация имени
      if (newName.length < 2 || newName.length > 30) {
        await ctx.reply(
          'Имя должно содержать от 2 до 30 символов. Попробуй ещё раз:',
          Markup.inlineKeyboard([
            [Markup.button.callback('❌ Отмена', 'cancel_edit')]
          ])
        );
        return;
      }

      const userId = ctx.from.id;

      try {
        ctx.db.updateUserName(userId, newName);

        await ctx.reply(`✅ Имя успешно изменено на: ${newName}`);

        // Обновляем данные пользователя
        ctx.wizard.state.user = ctx.db.getUser(userId);

        // Возвращаемся к показу профиля
        return ctx.scene.reenter();

      } catch (error) {
        console.error('Error updating name:', error);
        await ctx.reply('Произошла ошибка при обновлении имени.');
      }

      return;
    }

    // Обработка фото/видео
    if ((ctx.message?.photo || ctx.message?.video) && ctx.wizard.state.editMode === 'photo') {
      const userId = ctx.from.id;
      let photoFileId = null;
      let videoFileId = null;
      let isVideo = false;

      if (ctx.message.photo) {
        // Берём фото с наилучшим качеством
        const photos = ctx.message.photo;
        photoFileId = photos[photos.length - 1].file_id;
      } else if (ctx.message.video) {
        videoFileId = ctx.message.video.file_id;
        isVideo = true;
      }

      try {
        // Обновляем фото/видео в базе данных
        ctx.db.updateUserPhoto(userId, isVideo ? videoFileId : photoFileId, isVideo);

        const mediaType = isVideo ? 'Видео' : 'Фото';
        await ctx.reply(`✅ ${mediaType} успешно обновлено!`);

        // Обновляем данные пользователя
        ctx.wizard.state.user = ctx.db.getUser(userId);

        // Возвращаемся к показу профиля
        return ctx.scene.reenter();

      } catch (error) {
        console.error('Error updating photo/video:', error);
        await ctx.reply('Произошла ошибка при обновлении фото/видео.');
      }

      return;
    }

    // Если получили неожиданный ввод
    if (ctx.message) {
      if (ctx.wizard.state.editMode === 'photo') {
        await ctx.reply(
          'Пожалуйста, отправь фото или видео, либо нажми "Отмена".',
          Markup.inlineKeyboard([
            [Markup.button.callback('❌ Отмена', 'cancel_edit')]
          ])
        );
      } else if (ctx.wizard.state.editMode === 'name') {
        await ctx.reply(
          'Пожалуйста, отправь текстовое сообщение с новым именем, либо нажми "Отмена".',
          Markup.inlineKeyboard([
            [Markup.button.callback('❌ Отмена', 'cancel_edit')]
          ])
        );
      } else {
        await ctx.reply('Используй кнопки для редактирования профиля.');
      }
    }

  } catch (error) {
    console.error('Error in handleActionStep:', error);
    await ctx.reply('Произошла ошибка. Попробуй снова.');
  }
};

// Создание WizardScene
const editProfileScene = new Scenes.WizardScene(
  'editProfile',
  showProfileStep,
  handleActionStep
);

// Обработчики inline кнопок
editProfileScene.action(/edit_.*|back_to_menu|cancel_edit|gender_.*/, async (ctx) => {
  // Вызываем текущий step wizard для обработки callback
  return ctx.wizard.steps[ctx.wizard.cursor](ctx);
});

// Обработчик выхода из сцены по команде /cancel
editProfileScene.command('cancel', async (ctx) => {
  await ctx.reply(
    'Редактирование профиля отменено.',
    Markup.keyboard([
      ['🔍 Смотреть анкеты', '💬 Мои чаты'],
      ['👤 Моя анкета', '⚙️ Настройки']
    ]).resize()
  );
  return ctx.scene.leave();
});

module.exports = editProfileScene;
