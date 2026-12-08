export function validGuildIcon(guildId: unknown, icon: unknown): boolean {
  return typeof guildId === 'string' && /^\d{1,20}$/.test(guildId) &&
    typeof icon === 'string' && /^(?:a_)?[0-9a-f]{32}$/.test(icon)
}

export function guildIconUrl(guildId: string | null, icon: string | null) {
  return validGuildIcon(guildId, icon) ? `https://cdn.discordapp.com/icons/${guildId}/${icon}.png?size=128` : null
}
