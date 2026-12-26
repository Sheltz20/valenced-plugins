/**
 * Shared by Ben's plugins, so only one of them has a button in the chat bar at a time.
 * Works in any load order, and without the others installed.
 */
export interface Tools {
	/** Whether a server has saved bookings, where Quick Book's button is used */
	isBookingServer?(guildId: string): boolean
	listeners: Set<() => void>
}

const shared = globalThis as unknown as { benTools?: Tools }

export const tools = (): Tools =>
	(shared.benTools ??= { listeners: new Set() })

export function toolsChanged() {
	// Array.from, as the ES5 build can't spread or loop over a Set
	Array.from(tools().listeners).forEach(listener => listener())
}
