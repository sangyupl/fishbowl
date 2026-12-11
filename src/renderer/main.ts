import '@xterm/xterm/css/xterm.css'
import './styles.css'
import { initSettings } from './settings'
import { showPlans, showTodos } from './left-column'
import { upsertAgents, focusAgent, addEvents, feedPty, onPtyExit, newAgent, render, agentTitle } from './grid'
import { icon } from './icons'
import { initLayout } from './splits'

window.wall.onAgents(upsertAgents)
window.wall.onEvents(addEvents)
window.wall.onPtyData(feedPty)
window.wall.onPtyExit(onPtyExit)
window.wall.onPlan(showPlans)
window.wall.onFocusAgent(focusAgent)
window.wall.onTodos((l) => showTodos(l, focusAgent, agentTitle))
const na = document.getElementById('new-agent')!
na.onclick = () => void newAgent()
na.append(icon('plus'), 'New agent')
document.getElementById('settings')!.append(icon('gear'))
initSettings(render)
render()
void initLayout().then(render) // saved sizes: restore, then lay out again
