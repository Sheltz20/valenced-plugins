import {
	getModuleWithImportedPath,
	lookupModuleWithImportedPath,
} from '@valenced/discord/utils/modules/finders'
import { after } from '@valenced/patcher'
import { lookupGeneratedIconComponent } from '@valenced/utils/discord'
import { findInReactFiber } from '@valenced/utils/react'
import { useEffect, useState } from 'react'
import { upgrade } from './booking'
import { currentGuild, stores, watchBooked, watchChoices, watchCommands, watchEvents } from './discord'
import { DefaultDisplay, tidyMessages } from './display'
import { startReminders } from './reminder'
import SettingsComponent from './settings'
import { configureSetup, runSetup, showWelcome } from './setup'
import { openSheet } from './sheet'
import { tools, toolsChanged } from './tools'
import type { JsonStorage } from '@valenced/json-storage'
import type { FC, MemoExoticComponent, ReactElement, ReactNode } from 'react'
import type { Preset } from './booking'
import type { DisplaySettings } from './display'
import type { Favourite } from './finder'

export interface Settings {
	presets: Preset[]
	/** Categories to look for free spawns in, by server */
	areas?: Record<string, string[]>
	/** Starred spawns, by server */
	favourites?: Record<string, Favourite[]>
	/** Channels you've booked in, by server */
	bookedIn?: Record<string, string[]>
	/** How booking messages look */
	display?: Partial<DisplaySettings>
	/** The walkthrough was finished */
	setupDone?: boolean
	/** Was told about the walkthrough */
	welcomed?: boolean
	/** How many hours ahead the bot lets you book */
	ahead?: number
}

export const DefaultAhead = 51
const WelcomeDelay = 5000
const SetupDelay = 1500

const Folder = 'modules/chat_input/native/action_buttons'
const ButtonPath = `${Folder}/ChatInputActionButton.tsx`

interface ButtonModule {
	default: FC<{
		accessibilityLabel: string
		IconComponent: FC<any>
		onPress(): void
	}>
}

let storage: JsonStorage<Settings>
let button: ReactElement | undefined

const getPresets = () =>
	((storage.cache as Settings | undefined)?.presets ?? []).map(upgrade)

export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: { load: true, default: { presets: [] } },
	start({ cleanup, jsonStorage, plugin }) {
		storage = jsonStorage

		tools().isBookingServer = guildId =>
			getPresets().some(preset => preset.guildId === guildId)
		toolsChanged()

		cleanup(
			storage.subscribe(toolsChanged),
			() => {
				tools().isBookingServer = undefined
				toolsChanged()
			},
			configureSetup({
				getPresets,
				savePresets: presets => storage.set({ presets }),
				getAhead,
				setAhead: ahead => storage.set({ ahead }),
				getAreas: savedAreas,
				saveAreas,
				getFavourites,
				saveFavourites,
				finish: () => storage.set({ setupDone: true }),
				openMenu: (guildId, page) =>
					openMenu(guildId, presetsIn(guildId), undefined, page),
			}),
			welcome(),
			tidyMessages(
				() => ({
					...DefaultDisplay,
					...(storage.cache as Settings | undefined)?.display,
				}),
				e => plugin.reportError(e),
			),
			startReminders(
				getPresets,
				getAhead,
				(preset, day) =>
					openMenu(
						preset.guildId ?? '',
						presetsIn(preset.guildId),
						{ id: preset.id, day },
					),
				savePreset,
			),
			watchBooked((guildId, channelId) => {
				const known = bookedIn(guildId)
				if (known.indexOf(channelId) === -1)
					storage.set({ bookedIn: { [guildId]: [...known, channelId] } })
			}),
			watchChoices(),
			watchEvents(),
			watchCommands(
				getPresets,
				presets => {
					const first = !getPresets().length
					storage.set({ presets })
					// Once the bot has had a moment to answer
					if (first && !(storage.cache as Settings).setupDone)
						setTimeout(() => runSetup(presets[0]!.id), SetupDelay)
				},
				e => plugin.reportError(e),
			),
			getModuleWithImportedPath<{ default: MemoExoticComponent<FC> }>(
				`${Folder}/ChatInputActions.tsx`,
				({ default: Actions }) => {
					cleanup(
						after(Actions, 'type', tree => insertButton(tree as ReactElement)),
					)
				},
			),
		)
	},
	SettingsComponent,
})

const presetsIn = (guildId?: string) =>
	getPresets().filter(preset => preset.guildId === guildId)

const getAhead = () =>
	(storage.cache as Settings | undefined)?.ahead ?? DefaultAhead

const savedAreas = (guildId: string) =>
	(storage.cache as Settings | undefined)?.areas?.[guildId]

const saveAreas = (guildId: string, areas: string[]) => {
	storage.set({ areas: { [guildId]: areas } })
}

const getFavourites = (guildId: string) =>
	(storage.cache as Settings | undefined)?.favourites?.[guildId] ?? []

const saveFavourites = (guildId: string, favourites: Favourite[]) => {
	storage.set({ favourites: { [guildId]: favourites } })
}

/** Offers the walkthrough once, to people who haven't used it yet */
function welcome() {
	const timer = setTimeout(() => {
		const settings = storage.cache as Settings | undefined
		if (!settings || settings.welcomed || getPresets().length) return
		storage.set({ welcomed: true })
		showWelcome()
	}, WelcomeDelay)
	return () => clearTimeout(timer)
}

const bookedIn = (guildId: string) =>
	(storage.cache as Settings | undefined)?.bookedIn?.[guildId] ?? []

function savePreset(changed: Preset) {
	storage.set({
		presets: getPresets().map(preset =>
			preset.id === changed.id ? changed : preset,
		),
	})
}

function openMenu(
	guildId: string,
	presets: Preset[],
	start?: { id: string; day: number },
	page?: 'now',
) {
	openSheet({
		presets,
		start,
		page,
		save: savePreset,
		finder: {
			guildId,
			savedAreas: () => savedAreas(guildId),
			saveAreas: areas => saveAreas(guildId, areas),
			bookedIn: () => bookedIn(guildId),
			savedFavourites: () => getFavourites(guildId),
			saveFavourites: favourites => saveFavourites(guildId, favourites),
		},
	})
}

/** Only takes up space in servers you book in, or everywhere until something is saved */
export function isButtonShown() {
	const guildId = currentGuild()
	return !!guildId && (!getPresets().length || presetsIn(guildId).length > 0)
}

/** What the button does. The PC version has its own button. */
export function openQuickBook() {
	const guildId = currentGuild()
	if (!guildId) return
	const presets = presetsIn(guildId)
	if (presets.length) openMenu(guildId, presets)
	else runSetup()
}

function insertButton(tree: ReactElement) {
	const node = findInReactFiber(
		tree,
		(node): node is { props: { children: ReactNode[] } } =>
			Array.isArray(node.props?.children),
	)
	if (!node) return tree

	// Same element every render, so it can be found again in cached trees
	button ??= <QuickBookButton key="quick-book" />
	if (node.props.children.indexOf(button) === -1)
		node.props.children.push(button)

	return tree
}

function QuickBookButton() {
	const [, redraw] = useState(0)
	const [Button, setButton] = useState(
		() => lookupModuleWithImportedPath<ButtonModule>(ButtonPath)[0]?.default,
	)

	// Discord requires it inline, so it may not be initialized on first render
	useEffect(() => {
		if (Button) return

		return getModuleWithImportedPath<ButtonModule>(
			ButtonPath,
			({ default: Button }) => setButton(() => Button),
		)
	}, [Button])

	useEffect(() => {
		const update = () => redraw(n => n + 1)
		const unsubscribe = storage.subscribe(update)
		stores().SelectedChannelStore.addChangeListener(update)
		return () => {
			unsubscribe()
			stores().SelectedChannelStore.removeChangeListener(update)
		}
	}, [])

	if (!Button || !isButtonShown()) return null

	const Icon =
		lookupGeneratedIconComponent('CalendarIcon') ??
		lookupGeneratedIconComponent('ClockIcon') ??
		lookupGeneratedIconComponent('ChatIcon')
	if (!Icon) return null

	return (
		<Button
			accessibilityLabel="Quick Book"
			IconComponent={Icon as FC<any>}
			onPress={openQuickBook}
		/>
	)
}
