import { Design } from '@valenced/discord/design'
import { ScrollView } from 'react-native'
import type { ReactNode } from 'react'

/** A menu that scrolls. ActionSheet's own `scrollable` doesn't work for these. */
export function ScrollSheet({
	header,
	children,
}: {
	header: ReactNode
	children: ReactNode
}) {
	return (
		<Design.ActionSheet
			startExpanded
			keyboardShouldPersistTaps="handled"
			header={header}
		>
			{/* Room at the end, so the phone's own buttons don't cover the last row */}
			<ScrollView
				keyboardShouldPersistTaps="handled"
				contentContainerStyle={{ paddingBottom: 96 }}
			>
				<Design.Stack spacing={20}>{children}</Design.Stack>
			</ScrollView>
		</Design.ActionSheet>
	)
}
