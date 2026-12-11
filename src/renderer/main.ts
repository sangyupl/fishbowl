import '@xterm/xterm/css/xterm.css'
import './styles.css'
import { showPlans, showTodos } from './left-column'
import { upsertAgents, focusAgent, addEvents, feedPty, onPtyExit, newAgent, render } from './grid'

window.wall.onAgents(upsertAgents)
window.wall.onEvents(addEvents)
window.wall.onPtyData(feedPty)
window.wall.onPtyExit(onPtyExit)
window.wall.onPlan(showPlans)
window.wall.onFocusAgent(focusAgent)
window.wall.onTodos((l) => showTodos(l, focusAgent))
document.getElementById('new-agent')!.onclick = () => void newAgent()
render()
