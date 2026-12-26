import {
	getModuleWithImportedPath,
	lookupModuleWithImportedPath,
} from '@valenced/discord/utils/modules/finders'
import { after, before } from '@valenced/patcher'
import { lookupGeneratedIconComponent } from '@valenced/utils/discord'
import { findInReactFiber } from '@valenced/utils/react'
import { useEffect, useState } from 'react'
import { currentServer, stores } from './fill'
import SettingsComponent from './settings'
import { DefaultSettings, withDefaults } from './shared'
import { openSheet } from './sheet'
import { tools } from './tools'
import type { JsonStorage } from '@valenced/json-storage'
import type { FC, MemoExoticComponent, ReactElement, ReactNode } from 'react'
import type { Settings } from './shared'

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

const settings = () =>
	withDefaults(storage.cache as Partial<Settings> | undefined)

export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: { load: true, default: DefaultSettings },
	start({ cleanup, jsonStorage }) {
		storage = jsonStorage

		const patch = (file: string, right: boolean) =>
			getModuleWithImportedPath<{ default: MemoExoticComponent<FC> }>(
				`${Folder}/${file}`,
				({ default: Actions }) => {
					cleanup(
						after(Actions, 'type', tree =>
							insertButton(tree as ReactElement, right),
						),
					)
					if (right)
						cleanup(
							before(Actions as any, 'type', (args: any[]) => {
								if (settings().hideGift && args[0]?.shouldShowGiftButton)
									args[0] = { ...args[0], shouldShowGiftButton: false }
								return args as any
							}),
						)
				},
			)

		cleanup(
			patch('ChatInputActions.tsx', false),
			patch('ChatInputRightActions.tsx', true),
		)
	},
	SettingsComponent,
})

function insertButton(tree: ReactElement, right: boolean) {
	const node = findInReactFiber(
		tree,
		(node): node is { props: { children: ReactNode[] } } =>
			Array.isArray(node.props?.children),
	)
	if (!node) return tree

	// Same element every render, so it can be found again in cached trees
	button ??= <QuickRepliesButton key="quick-replies" />

	const { children } = node.props
	const index = children.indexOf(button)
	if (index !== -1) children.splice(index, 1)

	if (settings().right === right) {
		if (right) children.unshift(button)
		else children.push(button)
	}

	return tree
}

function QuickRepliesButton() {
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
		tools().listeners.add(update)
		stores().SelectedChannelStore.addChangeListener(update)
		return () => {
			unsubscribe()
			tools().listeners.delete(update)
			stores().SelectedChannelStore.removeChangeListener(update)
		}
	}, [])

	const server = currentServer()
	// Quick Book has its button there instead
	if (server && tools().isBookingServer?.(server)) return null
	if (server && settings().hiddenServers.includes(server)) return null

	const Icon =
		lookupGeneratedIconComponent('ChatIcon') ??
		lookupGeneratedIconComponent('CopyIcon')
	if (!Button || !Icon) return null

	return (
		<Button
			accessibilityLabel="Quick replies"
			IconComponent={Icon as FC<any>}
			onPress={() => openSheet(settings(), () => {
				if (server)
					storage.set({
						hiddenServers: [...settings().hiddenServers, server],
					})
			})}
		/>
	)
}
