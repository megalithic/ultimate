import { defineWebExtension } from '@/sdk/solid'
import { Picker, pickerDialog, TitlebarMachine } from './picker.solid.tsx'
import { OpeningBar, Rail } from './rail.solid.tsx'

export default defineWebExtension({
  slots: {
    'shell.rail': Rail,
    overlay: [OpeningBar, Picker],
    'titlebar.left': [{ component: TitlebarMachine, phone: true }],
  },
  commands: [
    {
      id: 'projects.go',
      title: 'Go to project…',
      run: (context) => context.open(pickerDialog),
    },
  ],
})
