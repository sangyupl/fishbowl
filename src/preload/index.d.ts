import type { WallApi } from '../shared/types'

declare global {
  interface Window {
    wall: WallApi
  }
}
