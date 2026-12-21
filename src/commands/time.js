export default {
  name: 'time',
  aliases: ['date'],
  category: 'General',
  description: 'Show current date and time',
  async run({ reply }) {
    const now = new Date().toLocaleString('en-GB', { timeZone: process.env.TIMEZONE || 'Africa/Nairobi', dateStyle: 'full', timeStyle: 'medium' });
    await reply(`🕒 ${now}`);
  }
};
