export interface Template {
	name: string
	/** `{user}` is the ticket creator, `{key}` is the copied license key */
	text: string
}

export interface Settings {
	templates: Template[]
	/** Put the button on the right of the chat box instead of the left */
	right: boolean
	/** Names that are never the customer, separated by commas */
	exclude: string
	/** Servers without the button */
	hiddenServers: string[]
	/** Hides Discord's gift button, for more room to type */
	hideGift: boolean
}

export const DefaultSettings: Settings = {
	right: false,
	exclude: 'benny, arcane, probot, tickets v2',
	hiddenServers: [],
	hideGift: true,
	templates: [
		{ name: 'Greeting', text: 'Hello {user}, how can I help?' },
		{
			name: 'Tibia Coins payment',
			text: 'Please send the Tibia Coins to: (character name)\n\nPlease let me know once the coins have been sent and I will generate your license key.',
		},
		{
			name: 'License key',
			text: 'Thanks for your purchase. Here is your license key: {key}\n\nIf you enjoy TibiaVision please tell your friends 🧡 it really helps!',
		},
	],
}

/** 0.1.0's greeting, swapped for the new one unless it was edited */
const OldGreeting = '{user} how can I help?'

export function withDefaults(stored: Partial<Settings> | undefined): Settings {
	const settings = { ...DefaultSettings, ...stored }
	return {
		...settings,
		templates: settings.templates.map(template =>
			template.text === OldGreeting
				? { ...template, text: DefaultSettings.templates[0]!.text }
				: template,
		),
	}
}
