import {
	ActionSheetActionCreators,
	ToastActionCreators,
} from '@valenced/discord/actions'
import { Design } from '@valenced/discord/design'
import { ScrollSheet } from './scroll'
import { useEffect, useState } from 'react'
import { applyTemplate, currentChannel, getTicket } from './fill'
import type { Person, Ticket } from './fill'
import type { Settings, Template } from './shared'

const SheetKey = 'dev.tibiavision.quick-replies'

interface SheetProps {
	templates: Template[]
	channelId: string
	loading: Promise<Ticket>
	hide(): void
}

function QuickRepliesSheet({ templates, channelId, loading, hide }: SheetProps) {
	const [ticket, setTicket] = useState<Ticket>()
	const [picked, setPicked] = useState<Person>()

	useEffect(() => {
		let open = true
		loading.then(ticket => open && setTicket(ticket))
		return () => {
			open = false
		}
	}, [loading])

	const creator = picked ?? ticket?.creator
	const people = ticket?.people ?? []

	const use = async (template: Template) => {
		ActionSheetActionCreators.hideActionSheet(SheetKey)
		try {
			// Tapping before the name has loaded still tags them
			const person = picked ?? (await loading).creator
			await applyTemplate(template, channelId, person?.id)
		} catch (e) {
			ToastActionCreators.open('QUICK_REPLIES', {
				text: `Quick reply failed: ${e}`,
				variant: 'critical',
			})
		}
	}

	return (
		<ScrollSheet
			header={
				<Design.BottomSheetTitleHeader
					title="Quick replies"
					subtitle={
						creator
							? `Tagging ${creator.name}`
							: ticket
								? 'Customer not found'
								: 'Finding customer…'
					}
				/>
			}
		>
			<Design.TableRowGroup>
				{templates.map((template, i) => (
					<Design.TableRow
						key={i}
						label={template.name || 'Untitled'}
						subLabel={template.text
							.split('{user}')
							.join(creator ? `@${creator.name}` : '@…')
							.split('{key}')
							.join('(copied key)')}
						subLabelLineClamp={2}
						onPress={() => use(template)}
					/>
				))}
			</Design.TableRowGroup>
			{people.length > (creator ? 1 : 0) && (
				<Design.TableRowGroup title="Who to tag">
					{people.map(person => (
						<Design.TableRow
							key={person.id}
							label={`${person.id === creator?.id ? '✓ ' : ''}${person.name}`}
							onPress={() => setPicked(person)}
						/>
					))}
				</Design.TableRowGroup>
			)}
			<Design.TableRowGroup>
				<Design.TableRow
					label="Hide this button in this server"
					onPress={() => {
						ActionSheetActionCreators.hideActionSheet(SheetKey)
						hide()
					}}
				/>
			</Design.TableRowGroup>
		</ScrollSheet>
	)
}

export function openSheet({ templates, exclude }: Settings, hide: () => void) {
	const channelId = currentChannel()
	if (!channelId) return

	// The other templates still work without it
	const loading = getTicket(channelId, exclude).catch(
		(): Ticket => ({ people: [] }),
	)

	ActionSheetActionCreators.openLazy(
		Promise.resolve({ default: QuickRepliesSheet }),
		SheetKey,
		{ templates, channelId, loading, hide },
	)
}
