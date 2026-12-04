import { Composition } from 'remotion';
import { MyScene } from './MyScene';
import { WalkTest, WALK_FRAMES } from './src/videos/boy-walk/WalkTest';

export const RemotionRoot = () => {
  return (
    <>
      <Composition
        id="MyScene"
        component={MyScene}
        durationInFrames={150}
        fps={30}
        width={1280}
        height={720}
      />
      <Composition
        id="WalkTest"
        component={WalkTest}
        durationInFrames={WALK_FRAMES}
        fps={30}
        width={1080}
        height={1920}
      />
    </>
  );
};
