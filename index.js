import { Client, GatewayIntentBits, EmbedBuilder, PermissionFlagsBits, REST, Routes } from 'discord.js';
import { createServer } from 'http';

const TOKEN = process.env.DISCORD_BOT_TOKEN || 'MTQxNTQyMzEzNzc3MTk0NTk5NA.GNbGoo.wpRdCI_cAwJpU9-sQ1ULKQErVMxeZ_y298YaJg';
const CLIENT_ID = '1415423137771945994';
const DB_API = process.env.DB_API_URL || 'https://poli.templates.pages.dev/api';

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages
  ]
});

// Register slash commands
const commands = [
  {
    name: 'downloadtemplate',
    description: 'Download your server as a template',
  },
  {
    name: 'help',
    description: 'Get help with Poli bot',
  }
];

const rest = new REST({ version: '10' }).setToken(TOKEN);

(async () => {
  try {
    console.log('Registering slash commands...');
    await rest.put(Routes.applicationCommands(CLIENT_ID), { body: commands });
    console.log('Slash commands registered!');
  } catch (error) {
    console.error('Error registering commands:', error);
  }
})();

client.on('ready', () => {
  console.log(`✅ Bot logged in as ${client.user.tag}`);
  client.user.setActivity('Managing Templates', { type: 'WATCHING' });
});

client.on('guildCreate', async (guild) => {
  console.log(`Bot added to: ${guild.name}`);
  
  const embed = new EmbedBuilder()
    .setColor('#5865f2')
    .setTitle('🎉 Thanks for adding Poli!')
    .setDescription('Poli helps you share and apply Discord server templates with ease.')
    .addFields(
      { name: '📋 Download Template', value: 'Use `/downloadtemplate` to save your server structure', inline: true },
      { name: '🌐 Manage Templates', value: 'Visit https://poli.templates.pages.dev to manage your templates', inline: true },
      { name: '⚡ Why Admin?', value: 'Admin permissions allow Poli to create/delete channels, roles, and apply templates fully. We only use these permissions when you explicitly run commands.', inline: false }
    )
    .setFooter({ text: 'Poli - Discord Template Manager' })
    .setTimestamp();

  const systemChannel = guild.systemChannel;
  if (systemChannel) {
    await systemChannel.send({ embeds: [embed] });
  }

  // Notify API
  try {
    await fetch(`${DB_API}/bot/guild-add`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        guildId: guild.id,
        guildName: guild.name,
        guildIcon: guild.icon,
        ownerId: guild.ownerId
      })
    });
  } catch (error) {
    console.error('Failed to notify API:', error);
  }
});

client.on('interactionCreate', async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  if (interaction.commandName === 'downloadtemplate') {
    await interaction.deferReply({ ephemeral: true });

    try {
      const guild = interaction.guild;
      
      // Check permissions
      if (!interaction.member.permissions.has(PermissionFlagsBits.Administrator)) {
        return interaction.editReply('❌ You need Administrator permission to download templates.');
      }

      // Fetch all channels
      const channels = await guild.channels.fetch();
      const channelData = channels.map(channel => ({
        name: channel.name,
        type: channel.type,
        position: channel.position,
        parentId: channel.parentId,
        topic: channel.topic,
        nsfw: channel.nsfw,
        rateLimitPerUser: channel.rateLimitPerUser,
        bitrate: channel.bitrate,
        userLimit: channel.userLimit
      }));

      // Fetch all roles
      const roles = await guild.roles.fetch();
      const roleData = roles
        .filter(role => !role.managed && role.name !== '@everyone')
        .map(role => ({
          name: role.name,
          color: role.color,
          hoist: role.hoist,
          position: role.position,
          permissions: role.permissions.bitfield.toString(),
          mentionable: role.mentionable
        }));

      const templateData = {
        channels: channelData,
        roles: roleData,
        guildName: guild.name,
        guildIcon: guild.icon
      };

      // Send to API
      const response = await fetch(`${DB_API}/bot/save-template`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guildId: guild.id,
          ownerId: guild.ownerId,
          templateData: JSON.stringify(templateData)
        })
      });

      if (response.ok) {
        const data = await response.json();
        
        const embed = new EmbedBuilder()
          .setColor('#3ba55d')
          .setTitle('✅ Template Downloaded!')
          .setDescription('Your server template has been saved as a draft.')
          .addFields(
            { name: '📊 Channels', value: `${channelData.length}`, inline: true },
            { name: '🎭 Roles', value: `${roleData.length}`, inline: true },
            { name: '🔗 Edit Template', value: `[Click here](https://poli.templates.pages.dev/editor/${data.templateId})`, inline: false }
          )
          .setFooter({ text: 'Visit the website to publish your template' })
          .setTimestamp();

        await interaction.editReply({ embeds: [embed] });
      } else {
        await interaction.editReply('❌ Failed to save template. Please try again.');
      }
    } catch (error) {
      console.error('Error downloading template:', error);
      await interaction.editReply('❌ An error occurred while downloading the template.');
    }
  }

  if (interaction.commandName === 'help') {
    const embed = new EmbedBuilder()
      .setColor('#5865f2')
      .setTitle('📚 Poli Help')
      .setDescription('Poli is a Discord template sharing platform.')
      .addFields(
        { name: '/downloadtemplate', value: 'Download your server structure as a template', inline: false },
        { name: '/help', value: 'Show this help message', inline: false },
        { name: '🌐 Website', value: '[poli.templates.pages.dev](https://poli.templates.pages.dev)', inline: false },
        { name: '⚡ Why Admin Permissions?', value: 'Admin permissions allow Poli to fully replicate server structures including channels, roles, and permissions. We only use these when you explicitly run commands.', inline: false }
      )
      .setFooter({ text: 'Poli - Discord Template Manager' })
      .setTimestamp();

    await interaction.reply({ embeds: [embed], ephemeral: true });
  }
});

// HTTP server for template application
const server = createServer(async (req, res) => {
  if (req.method === 'POST' && req.url === '/apply-template') {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', async () => {
      try {
        const { serverId, templateData } = JSON.parse(body);
        const data = JSON.parse(templateData);
        
        const guild = client.guilds.cache.get(serverId);
        if (!guild) {
          res.writeHead(404);
          res.end(JSON.stringify({ error: 'Guild not found' }));
          return;
        }

        // Apply roles
        for (const roleData of data.roles) {
          await guild.roles.create({
            name: roleData.name,
            color: roleData.color,
            hoist: roleData.hoist,
            permissions: roleData.permissions,
            mentionable: roleData.mentionable
          });
        }

        // Apply channels
        for (const channelData of data.channels) {
          await guild.channels.create({
            name: channelData.name,
            type: channelData.type,
            topic: channelData.topic,
            nsfw: channelData.nsfw,
            rateLimitPerUser: channelData.rateLimitPerUser,
            bitrate: channelData.bitrate,
            userLimit: channelData.userLimit
          });
        }

        res.writeHead(200);
        res.end(JSON.stringify({ success: true }));
      } catch (error) {
        console.error('Error applying template:', error);
        res.writeHead(500);
        res.end(JSON.stringify({ error: 'Failed to apply template' }));
      }
    });
  } else {
    res.writeHead(404);
    res.end();
  }
});

server.listen(3001, () => {
  console.log('🌐 Bot API server running on port 3001');
});

client.login(TOKEN);
