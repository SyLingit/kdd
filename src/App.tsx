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
          humanName={controller.humanName}
          careerStats={controller.careerStats}
          matchPrefs={controller.matchPrefs}
          playerLedger={controller.playerLedger}
          seatCareerStats={controller.seatCareerStats}
          recentRounds={controller.recentRounds}
          savedMatch={controller.savedMatch}
          speed={controller.speed}
          cameraPreset={controller.cameraPreset}
          onChangeSpeed={controller.setSpeed}
          onChangeCameraPreset={controller.setCameraPreset}
          onStartMatch={controller.startMatch}
          onResumeMatch={controller.resumeSavedMatch}
          onUpdateHumanName={controller.updateHumanName}
          onResetAllScores={controller.resetAllScores}
          onSaveCustomBalances={controller.setPlayerBalances}
          onResetStats={controller.resetCareerStats}
        />
      )}
    </div>
  );
}

export default App;
