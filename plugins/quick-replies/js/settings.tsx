import Page from '@valenced/components/Page'
import { ToastActionCreators } from '@valenced/discord/actions'
import { Design } from '@valenced/discord/design'
import { Clipboard } from '@valenced/externals/react-native-clipboard'
import { useEffect, useRef, useState } from 'react'
import { ScrollView } from 'react-native'
import { debug } from './fill'
import { withDefaults } from './shared'
import type { PluginSettingsComponent } from '@valenced/plugins/types'
import type { ComponentProps } from 'react'
import type { Settings, Template } from './shared'

type Props = ComponentProps<PluginSettingsComponent<{ jsonStorage: Settings }>>

const SaveDelay = 500

export default function SettingsComponent({
	api: { jsonStorage: storage },
}: Props) {
	const stored = withDefaults(storage.use())
	// Edited here first, as typing would lag behind storage
	const [templates, setTemplates] = useState(stored.templates)
	const [exclude, setExclude] = useState(stored.exclude)
	const pending = useRef<{ timer: any; save(): void } | null>(null)

	// Leaving the page saves right away
	useEffect(
		() => () => {
			if (!pending.current) return
			clearTimeout(pending.current.timer)
			pending.current.save()
		},
		[],
	)

	const update = (templates: Template[]) => {
		setTemplates(templates)
		if (pending.current) clearTimeout(pending.current.timer)
		const save = () => {
			pending.current = null
			storage.set({ templates })
		}
		pending.current = { save, timer: setTimeout(save, SaveDelay) }
	}
	const edit = (index: number, change: Partial<Template>) =>
		update(templates.map((t, i) => (i === index ? { ...t, ...change } : t)))

	return (
		<ScrollView keyboardShouldPersistTaps="handled">
			<Page>
				<Design.TableRowGroup
					title="Placeholders"
					description="{user} tags whoever opened the ticket. {key} is the license key you last copied."
				>
					<Design.TableSwitchRow
						label="Button on the right of the chat box"
						value={stored.right}
						onValueChange={(right: boolean) => storage.set({ right })}
					/>
					<Design.TableSwitchRow
						label="Hide Discord's gift button"
						value={stored.hideGift}
						onValueChange={(hideGift: boolean) => storage.set({ hideGift })}
					/>
					{stored.hiddenServers.length > 0 && (
						<Design.TableRow
							label="Show the button in every server again"
							subLabel={`Hidden in ${stored.hiddenServers.length}`}
							onPress={() => storage.set({ hiddenServers: [] })}
						/>
					)}
				</Design.TableRowGroup>
				<Design.TextInput
					label="Never tag (names, separated by commas)"
					value={exclude}
					onChange={(exclude: string) => {
						setExclude(exclude)
						storage.set({ exclude })
					}}
				/>
				{templates.map((template, i) => (
					<Design.Stack key={i} spacing={8}>
						<Design.TextInput
							label={`Reply ${i + 1}`}
							placeholder="Name"
							value={template.name}
							onChange={(name: string) => edit(i, { name })}
						/>
						<Design.TextArea
							placeholder="Message"
							value={template.text}
							onChange={(text: string) => edit(i, { text })}
						/>
						<Design.Button
							text="Remove"
							size="sm"
							variant="secondary"
							onPress={() => update(templates.filter((_, n) => n !== i))}
						/>
					</Design.Stack>
				))}
				<Design.Button
					text="Add reply"
					onPress={() => update([...templates, { name: '', text: '' }])}
				/>
				<Design.TableRowGroup title="Tags the wrong person?">
					<Design.TableRow
						label="Copy debug info"
						subLabel="Open the menu in a ticket first"
						onPress={() => {
							Clipboard.setString(
								JSON.stringify({ version: '0.1.6', ...debug }, null, 2),
							)
							ToastActionCreators.open('QUICK_REPLIES', {
								text: 'Debug info copied',
							})
						}}
					/>
				</Design.TableRowGroup>
			</Page>
		</ScrollView>
	)
}
