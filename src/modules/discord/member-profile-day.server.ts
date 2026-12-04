// A calendar boundary keeps two successive scheduled runs eligible even if their start times differ.
export const nextDiscordProfileDay = "(date_trunc('day',now() AT TIME ZONE 'Asia/Seoul') + interval '1 day') AT TIME ZONE 'Asia/Seoul'"
