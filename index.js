require('dotenv').config();

const {
  Client,
  GatewayIntentBits,
  Partials,
  EmbedBuilder,
  ButtonBuilder,
  ButtonStyle,
  ActionRowBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  SlashCommandBuilder,
  REST,
  Routes,
  PermissionFlagsBits,
} = require('discord.js');

const TOKEN = process.env.TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;
const GUILD_ID = process.env.GUILD_ID;
const LOG_CHANNEL_ID = process.env.LOG_CHANNEL_ID;
const STAFF_ROLE_ID = process.env.STAFF_ROLE_ID;

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.DirectMessages,
  ],
  partials: [Partials.Channel],
});

const processedApplications = new Set();

const commands = [
  new SlashCommandBuilder()
    .setName('basvuru')
    .setDescription('Başvuru mesajını bu kanala gönderir.')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .toJSON(),
];

async function registerCommands() {
  const rest = new REST({ version: '10' }).setToken(TOKEN);
  try {
    console.log('Slash komutları kaydediliyor...');
    await rest.put(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), {
      body: commands,
    });
    console.log('Slash komutları başarıyla kaydedildi.');
  } catch (error) {
    console.error('Komut kaydı hatası:', error);
  }
}

client.once('ready', async () => {
  console.log(`Bot hazır: ${client.user.tag}`);
  console.log(`Bot ID: ${client.user.id}`);
  console.log(
    `Eğer komutlar kaydedilemiyorsa, botu şu link ile sunucuya ekleyin:\n` +
    `https://discord.com/oauth2/authorize?client_id=${CLIENT_ID}&scope=bot+applications.commands&permissions=8`
  );
  await registerCommands();
});

client.on('interactionCreate', async (interaction) => {
  if (interaction.isChatInputCommand()) {
    await handleSlashCommand(interaction);
  } else if (interaction.isButton()) {
    await handleButton(interaction);
  } else if (interaction.isModalSubmit()) {
    await handleModalSubmit(interaction);
  }
});

async function handleSlashCommand(interaction) {
  if (interaction.commandName !== 'basvuru') return;

  const embed = new EmbedBuilder()
    .setTitle('📋 Personel Başvurusu')
    .setDescription(
      'Ekibimize katılmak için aşağıdaki butona tıklayarak başvuru formunu doldurun.\n\n' +
      '**Dikkat:** Başvurunuz yetkili ekibimiz tarafından değerlendirilecektir.\n' +
      'Lütfen tüm soruları eksiksiz ve dürüstçe yanıtlayın.'
    )
    .setColor(0x57F287)
    .setFooter({ text: 'Başvuru Sistemi • Her başvuru dikkatlice incelenir.' })
    .setTimestamp();

  const button = new ButtonBuilder()
    .setCustomId('basvuru_yap')
    .setLabel('Başvuru Yap')
    .setStyle(ButtonStyle.Success)
    .setEmoji('📝');

  const row = new ActionRowBuilder().addComponents(button);

  await interaction.reply({ embeds: [embed], components: [row] });
}

async function handleButton(interaction) {
  const { customId } = interaction;

  if (customId === 'basvuru_yap') {
    const modal = new ModalBuilder()
      .setCustomId('basvuru_modal')
      .setTitle('Personel Başvuru Formu');

    const isimYas = new TextInputBuilder()
      .setCustomId('isim_yas')
      .setLabel('İsminiz ve Yaşınız?')
      .setStyle(TextInputStyle.Short)
      .setPlaceholder('Örn: Ahmet, 22')
      .setRequired(true)
      .setMaxLength(100);

    const aktifSaat = new TextInputBuilder()
      .setCustomId('aktif_saat')
      .setLabel('Aktif Saat Aralığınız?')
      .setStyle(TextInputStyle.Short)
      .setPlaceholder('Örn: 14:00 - 22:00')
      .setRequired(true)
      .setMaxLength(100);

    const tecrube = new TextInputBuilder()
      .setCustomId('tecrube')
      .setLabel('Şuana Kadarki Tecrübeleriniz?')
      .setStyle(TextInputStyle.Paragraph)
      .setPlaceholder('Daha önce hangi sunucularda görev yaptınız?')
      .setRequired(true)
      .setMaxLength(500);

    const yardim = new TextInputBuilder()
      .setCustomId('yardim')
      .setLabel('Bize Hangi Konularda Yardımcı Olabilirsiniz?')
      .setStyle(TextInputStyle.Paragraph)
      .setPlaceholder('Hangi alanlarda destek sağlayabileceğinizi belirtin.')
      .setRequired(true)
      .setMaxLength(500);

    const neden = new TextInputBuilder()
      .setCustomId('neden')
      .setLabel('Neden Bizi Tercih Ediyorsunuz?')
      .setStyle(TextInputStyle.Paragraph)
      .setPlaceholder('Neden bu sunucuya katılmak istiyorsunuz?')
      .setRequired(true)
      .setMaxLength(500);

    modal.addComponents(
      new ActionRowBuilder().addComponents(isimYas),
      new ActionRowBuilder().addComponents(aktifSaat),
      new ActionRowBuilder().addComponents(tecrube),
      new ActionRowBuilder().addComponents(yardim),
      new ActionRowBuilder().addComponents(neden),
    );

    await interaction.showModal(modal);
    return;
  }

  if (customId.startsWith('kabul_et_') || customId.startsWith('reddet_')) {
    await handleStaffDecision(interaction);
  }
}

async function handleStaffDecision(interaction) {
  const { customId, guild, member } = interaction;

  const staffRole = guild.roles.cache.get(STAFF_ROLE_ID);
  const isAdmin = member.permissions.has(PermissionFlagsBits.Administrator);
  const isStaff = staffRole ? member.roles.cache.has(STAFF_ROLE_ID) : false;

  if (!isAdmin && !isStaff) {
    return interaction.reply({
      content: '❌ Bu butonu kullanmak için yetkiniz bulunmamaktadır.',
      ephemeral: true,
    });
  }

  const parts = customId.split('_');
  const action = parts[0] === 'kabul' ? 'kabul' : 'reddet';
  const applicantId = parts[parts.length - 1];

  if (processedApplications.has(`${interaction.message.id}`)) {
    return interaction.reply({
      content: '⚠️ Bu başvuru zaten işleme alınmış.',
      ephemeral: true,
    });
  }

  processedApplications.add(`${interaction.message.id}`);

  const originalEmbed = interaction.message.embeds[0];
  if (!originalEmbed) {
    return interaction.reply({ content: '❌ Embed bulunamadı.', ephemeral: true });
  }

  let applicantMember;
  try {
    applicantMember = await guild.members.fetch(applicantId);
  } catch {
    applicantMember = null;
  }

  if (action === 'kabul') {
    if (applicantMember) {
      try {
        await applicantMember.roles.add(STAFF_ROLE_ID);
      } catch {
        console.error('Rol verilemedi.');
      }

      try {
        await applicantMember.send(
          '✅ **Tebrikler!**\n\nBaşvurunuz kabul edildi. Aramıza hoş geldin! 🎉'
        );
      } catch {
        console.error('DM gönderilemedi.');
      }
    }

    const updatedEmbed = EmbedBuilder.from(originalEmbed)
      .setColor(0x57F287)
      .setFooter({
        text: `✅ Kabul Eden: ${interaction.user.tag} • ${new Date().toLocaleString('tr-TR')}`,
      });

    const disabledRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('kabul_disabled')
        .setLabel('✅ Kabul Edildi')
        .setStyle(ButtonStyle.Success)
        .setDisabled(true),
      new ButtonBuilder()
        .setCustomId('reddet_disabled')
        .setLabel('❌ Reddet')
        .setStyle(ButtonStyle.Danger)
        .setDisabled(true),
    );

    await interaction.update({ embeds: [updatedEmbed], components: [disabledRow] });

  } else {
    if (applicantMember) {
      try {
        await applicantMember.send(
          '❌ **Üzgünüz.**\n\nBaşvurunuz reddedildi. Gelecekte tekrar başvurabilirsiniz.'
        );
      } catch {
        console.error('DM gönderilemedi.');
      }
    }

    const updatedEmbed = EmbedBuilder.from(originalEmbed)
      .setColor(0xED4245)
      .setFooter({
        text: `❌ Reddeden: ${interaction.user.tag} • ${new Date().toLocaleString('tr-TR')}`,
      });

    const disabledRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('kabul_disabled')
        .setLabel('✅ Kabul Et')
        .setStyle(ButtonStyle.Success)
        .setDisabled(true),
      new ButtonBuilder()
        .setCustomId('reddet_disabled')
        .setLabel('❌ Reddedildi')
        .setStyle(ButtonStyle.Danger)
        .setDisabled(true),
    );

    await interaction.update({ embeds: [updatedEmbed], components: [disabledRow] });
  }
}

async function handleModalSubmit(interaction) {
  if (interaction.customId !== 'basvuru_modal') return;

  const isimYas = interaction.fields.getTextInputValue('isim_yas');
  const aktifSaat = interaction.fields.getTextInputValue('aktif_saat');
  const tecrube = interaction.fields.getTextInputValue('tecrube');
  const yardim = interaction.fields.getTextInputValue('yardim');
  const neden = interaction.fields.getTextInputValue('neden');

  const { user, guild } = interaction;

  const logChannel = guild.channels.cache.get(LOG_CHANNEL_ID);
  if (!logChannel) {
    return interaction.reply({
      content: '❌ Log kanalı bulunamadı. Lütfen yöneticiye bildirin.',
      ephemeral: true,
    });
  }

  const applicationEmbed = new EmbedBuilder()
    .setTitle('📋 Yeni Personel Başvurusu')
    .setColor(0xFEE75C)
    .setThumbnail(user.displayAvatarURL({ dynamic: true }))
    .addFields(
      { name: '👤 Başvuran', value: `${user} (${user.tag})`, inline: true },
      { name: '🆔 Kullanıcı ID', value: `\`${user.id}\``, inline: true },
      { name: '\u200B', value: '\u200B', inline: false },
      { name: '📛 İsim ve Yaş', value: isimYas },
      { name: '🕐 Aktif Saat Aralığı', value: aktifSaat },
      { name: '📚 Tecrübeler', value: tecrube },
      { name: '🤝 Yardımcı Olabileceği Konular', value: yardim },
      { name: '💬 Neden Bizi Tercih Ediyor?', value: neden },
    )
    .setFooter({ text: `Başvuru Zamanı: ${new Date().toLocaleString('tr-TR')}` })
    .setTimestamp();

  const kabul = new ButtonBuilder()
    .setCustomId(`kabul_et_${user.id}`)
    .setLabel('✅ Kabul Et')
    .setStyle(ButtonStyle.Success);

  const reddet = new ButtonBuilder()
    .setCustomId(`reddet_${user.id}`)
    .setStyle(ButtonStyle.Danger)
    .setLabel('❌ Reddet');

  const row = new ActionRowBuilder().addComponents(kabul, reddet);

  await logChannel.send({ embeds: [applicationEmbed], components: [row] });

  await interaction.reply({
    content: '✅ Başvurunuz başarıyla alındı! Ekibimiz en kısa sürede değerlendirecektir.',
    ephemeral: true,
  });
}

client.login(TOKEN);
