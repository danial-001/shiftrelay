import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import { Composition, Still } from 'remotion';
import { Cover, Story, TOTAL } from './Story';
import { FPS, H, W } from './theme';

export function Root() {
  return (
    <>
      <Composition id="ShiftRelayStory" component={Story} durationInFrames={TOTAL} fps={FPS} width={W} height={H} />
      <Still id="Cover" component={Cover} width={W} height={H} />
    </>
  );
}
