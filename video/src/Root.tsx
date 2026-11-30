import { Composition } from 'remotion'
import { Demo, TOTAL_FRAMES } from './Demo'
import { FPS, H, W } from './theme'

export function Root() {
  return <Composition id="FlowForgeDemo" component={Demo} durationInFrames={TOTAL_FRAMES} fps={FPS} width={W} height={H} />
}
