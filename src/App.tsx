import { OrientationGuard } from './ui/components/OrientationGuard.tsx';
import { useMahjongController } from './ui/hooks/useMahjongController.ts';
import { LobbyScreen } from './ui/screens/LobbyScreen.tsx';
import { TableScreen } from './ui/screens/TableScreen.tsx';

export function App() {
  const controller = useMahjongController();

  return (
    <div data-theme="tencent-emerald" className="h-dvh w-dvw overflow-hidden">
      <OrientationGuard />
      {controller.gameState ? (
        <TableScreen controller={controller} />
      ) : (
        <LobbyScreen
          careerStats={controller.careerStats}
          speed={controller.speed}
          cameraPreset={controller.cameraPreset}
          onChangeSpeed={controller.setSpeed}
          onChangeCameraPreset={controller.setCameraPreset}
          onStartMatch={controller.startMatch}
          onResetStats={controller.resetCareerStats}
        />
      )}
    </div>
  );
}

export default App;
