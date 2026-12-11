import { useCallback, useEffect, useRef, useState } from 'react';
import { GameEngine } from './engine/GameEngine';
import { AtmosphereSnapshot } from './engine/EnvironmentAtmosphere';
import {
  createDefaultWinchTelemetry,
  DriveMode,
  GearSelectionMode,
  VehicleTelemetry,
} from './vehicles/VehicleController';
import { TouchVehicleControls } from './controls/InputManager';
import { CameraMode } from './camera/CameraManager';
import { ALL_VEHICLES, getVehicleById } from './vehicles/configs';
import { VehicleCustomization } from './vehicles/configs/types';
import {
  createDefaultSaveState,
  GameSettings,
  loadSaveState,
  persistSaveState,
  SaveState,
} from './save/SaveManager';
import { generateMissionBoard } from './missions/MissionGenerator';
import { MissionDefinition, MissionResult, MissionRuntimeSnapshot } from './missions/types';
import { awardMissionReward, purchaseVehicle } from './economy/EconomyManager';
import { playUiClickSound } from './audio/OffroadAudio';
import { AppRoute, NavigationBar } from './ui/components/NavigationBar';
import { LoadingScreen } from './ui/components/LoadingScreen';
import { MainMenu } from './ui/menus/MainMenu';
import { VehicleCollection } from './ui/directory/VehicleCollection';
import { VehicleProfile } from './ui/profile/VehicleProfile';
import { VehicleGarage } from './ui/garage/VehicleGarage';
import { WorldSelection } from './ui/world/WorldSelection';
import { SettingsPage } from './ui/menus/SettingsPage';
import { GameHUD } from './ui/hud/GameHUD';
import { MobileDrivingHUD } from './ui/hud/MobileDrivingHUD';
import { PauseMenu } from './ui/menus/PauseMenu';
import { MissionBoard } from './ui/missions/MissionBoard';
import { MissionResultModal } from './ui/missions/MissionResultModal';
import { CustomWaypoint } from './ui/map/HighlandTopoMap';
import { MapModal } from './ui/map/MapModal';
import { useDeviceProfile } from './utils/deviceDetection';
import { normalizeSaveState } from './save/SaveManager';
import {
  apiClient,
  ApiError,
  subscribeConnectionState,
  type ConnectionState,
  type GuestPlayer,
} from './api/client';
import { PlayerNameModal } from './ui/account/PlayerNameModal';
import { LeaderboardModal } from './ui/leaderboard/LeaderboardModal';

const GUEST_NAME_STORAGE_KEY = 'offroad_guest_name';
const GUEST_ID_STORAGE_KEY = 'offroad_guest_id';

function readStoredGuestName(): string {
  try {
    return (window.localStorage.getItem(GUEST_NAME_STORAGE_KEY) ?? '').trim();
  } catch {
    return '';
  }
}

function getOrCreateStoredGuestId(): string {
  try {
    const existing = window.localStorage.getItem(GUEST_ID_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{12,64}$/.test(existing)) {
      return existing;
    }
    const fresh = crypto.randomUUID();
    window.localStorage.setItem(GUEST_ID_STORAGE_KEY, fresh);
    return fresh;
  } catch {
    return crypto.randomUUID();
  }
}

const INITIAL_TELEMETRY: VehicleTelemetry = {
  speedKmh: 0,
  rpm: 800,
  gearLabel: '1',
  gearSelection: 'AUTO',
  driveMode: '4H',
  diffLock: false,
  headlightsOn: true,
  surface: 'Asphalt',
  locationLabel: 'Highland Basecamp',
  altitudeM: 8,
  pitchDeg: 0,
  rollDeg: 0,
  headingDeg: 0,
  wheelSlip: 0,
  inWater: false,
  waterDepthCm: 0,
  waterWarning: false,
  fuelPct: 98,
  engineTempC: 86,
  bodyHealthPct: 100,
  tireConditionPct: 100,
  cargoIntegrityPct: 100,
  overheated: false,
  distanceDrivenM: 0,
  posX: 0,
  posZ: -6,
  wheelContacts: [true, true, true, true],
  suspensionCompression: [0, 0, 0, 0],
  winch: createDefaultWinchTelemetry(),
};

const INITIAL_MISSION_SNAPSHOT: MissionRuntimeSnapshot = {
  active: false,
  mission: null,
  status: 'idle',
  currentCheckpointIdx: 0,
  totalCheckpoints: 0,
  nextCheckpointLabel: '',
  nextCheckpointX: 0,
  nextCheckpointZ: 0,
  distanceToNextM: 0,
  relativeBearingDeg: 0,
  elapsedSec: 0,
  timeRemainingSec: null,
  cargoIntegrityPct: 100,
};

export default function App() {
  const deviceProfile = useDeviceProfile();
  const [saveState, setSaveState] = useState<SaveState>(() => createDefaultSaveState());
  const saveStateRef = useRef<SaveState>(saveState);
  saveStateRef.current = saveState;

  const [route, setRoute] = useState<AppRoute>('home');
  const [profileVehicleId, setProfileVehicleId] = useState<string>(ALL_VEHICLES[0].id);
  const [isPlaying, setIsPlaying] = useState(false);
  const [shopFeedback, setShopFeedback] = useState<string | null>(null);

  // Active driving engine state
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const [loadProgress, setLoadProgress] = useState(0);
  const [loadStage, setLoadStage] = useState('Initializing simulation...');
  const [isEngineReady, setIsEngineReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [showInGameMissions, setShowInGameMissions] = useState(false);
  const [showInGameMap, setShowInGameMap] = useState(false);
  const showInGameMissionsRef = useRef(false);
  const showInGameMapRef = useRef(false);
  showInGameMissionsRef.current = showInGameMissions;
  showInGameMapRef.current = showInGameMap;
  const [customWaypoint, setCustomWaypoint] = useState<CustomWaypoint | null>(null);
  const [missionResultModal, setMissionResultModal] = useState<MissionResult | null>(null);
  const [hudHidden, setHudHidden] = useState(false);
  const [cameraMode, setCameraMode] = useState<CameraMode>('third-person');
  const [telemetry, setTelemetry] = useState<VehicleTelemetry>(INITIAL_TELEMETRY);
  const telemetryRef = useRef<VehicleTelemetry>(INITIAL_TELEMETRY);
  telemetryRef.current = telemetry;
  const [atmosphere, setAtmosphere] = useState<AtmosphereSnapshot | null>(null);
  const [missionSnapshot, setMissionSnapshot] = useState<MissionRuntimeSnapshot>(
    INITIAL_MISSION_SNAPSHOT,
  );

  // Guest Player Profile & Shared Leaderboard State (Bearer token lives strictly in client memory)
  const [guestName, setGuestName] = useState<string>(() => readStoredGuestName());
  const [guestPlayer, setGuestPlayer] = useState<GuestPlayer | null>(null);
  const guestPlayerRef = useRef<GuestPlayer | null>(null);
  guestPlayerRef.current = guestPlayer;
  const [connectionState, setConnectionState] = useState<ConnectionState>('online');
  const [showPlayerModal, setShowPlayerModal] = useState<boolean>(() => readStoredGuestName().length === 0);
  const [isFirstTimePrompt, setIsFirstTimePrompt] = useState<boolean>(() => readStoredGuestName().length === 0);
  const [showLeaderboardModal, setShowLeaderboardModal] = useState(false);
  const purchaseInFlightRef = useRef(false);
  const distanceBufferMRef = useRef(0);

  useEffect(() => {
    return subscribeConnectionState(setConnectionState);
  }, []);

  const updateAndPersist = (updater: (prev: SaveState) => SaveState) => {
    setSaveState((prev) => {
      const next = updater(prev);
      void persistSaveState(next);
      return next;
    });
  };

  const applyServerProfile = (serverProfile: Partial<SaveState>) => {
    const normalized = normalizeSaveState(serverProfile);
    if (!serverProfile.availableMissions || serverProfile.availableMissions.length === 0) {
      normalized.availableMissions = generateMissionBoard(4);
      void apiClient.saveMissionBoard(normalized.availableMissions).catch(() => {});
    }
    setSaveState(normalized);
    setHudHidden(!normalized.settings.showHudByDefault);
    void persistSaveState(normalized);
  };

  // Load persisted IndexedDB save and auto-connect returning guest driver on startup
  useEffect(() => {
    void loadSaveState().then((loaded) => {
      setSaveState(loaded);
      setHudHidden(!loaded.settings.showHudByDefault);
    });

    const savedName = readStoredGuestName();
    if (savedName.length >= 2) {
      const guestId = getOrCreateStoredGuestId();
      void apiClient
        .initGuest(guestId, savedName)
        .then((res) => {
          setGuestPlayer(res.guest);
          setGuestName(res.guest.displayName);
          if (res.profile && !res.isNew) {
            applyServerProfile(res.profile);
          } else if (res.isNew) {
            // Sync initial mission board on brand-new server profile
            const board = saveStateRef.current.availableMissions;
            if (board.length > 0) {
              void apiClient.saveMissionBoard(board).catch(() => {});
            }
          }
        })
        .catch(() => {
          // Offline local save still works smoothly
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSaveDisplayName = async (nextName: string): Promise<{ ok: boolean; message?: string }> => {
    const clean = nextName.trim().replace(/\s+/g, ' ');
    try {
      window.localStorage.setItem(GUEST_NAME_STORAGE_KEY, clean);
    } catch {
      // Ignore storage quota issues
    }
    setGuestName(clean);
    const guestId = getOrCreateStoredGuestId();

    try {
      if (guestPlayerRef.current) {
        await apiClient.updateGuestName(clean);
        setGuestPlayer((prev) => (prev ? { ...prev, displayName: clean } : prev));
      } else {
        const res = await apiClient.initGuest(guestId, clean);
        setGuestPlayer(res.guest);
        if (res.profile && !res.isNew) {
          applyServerProfile(res.profile);
        } else {
          const board = saveStateRef.current.availableMissions;
          if (board.length > 0) {
            void apiClient.saveMissionBoard(board).catch(() => {});
          }
        }
      }
      setIsFirstTimePrompt(false);
      return { ok: true };
    } catch (err) {
      if (err instanceof ApiError && err.status >= 400 && err.status < 500) {
        return { ok: false, message: err.message };
      }
      // Network offline: localStorage already persisted the display name cleanly
      setIsFirstTimePrompt(false);
      return { ok: true };
    }
  };

  const activeVehicle = getVehicleById(saveState.selectedVehicleId);
  const activeCustomization =
    saveState.customizations[activeVehicle.id] ?? activeVehicle.defaultCustomization;

  // Mount & tear down 3D GameEngine when entering/exiting driving mode
  useEffect(() => {
    if (!isPlaying) return;
    const container = viewportRef.current;
    if (!container) return;

    setIsEngineReady(false);
    setLoadProgress(5);
    setLoadStage('Loading Rapier physics & Three.js...');
    setLoadError(null);
    setIsPaused(false);
    setShowInGameMissions(false);
    setShowInGameMap(false);
    setMissionResultModal(null);
    setCameraMode('third-person');
    setMissionSnapshot(INITIAL_MISSION_SNAPSHOT);
    setHudHidden(!saveStateRef.current.settings.showHudByDefault);

    const engine = new GameEngine(
      container,
      activeVehicle,
      activeCustomization,
      saveStateRef.current.settings.graphicsQuality,
      {
        onProgress: (pct, stage) => {
          setLoadProgress(pct);
          setLoadStage(stage);
        },
        onReady: () => {
          const cur = saveStateRef.current;
          engine.setAudioMuted(cur.settings.audioMuted);
          setIsEngineReady(true);

          // Auto-launch any accepted contract
          if (cur.activeMissionId) {
            const pendingMission = cur.availableMissions.find(
              (m) => m.instanceId === cur.activeMissionId,
            );
            if (pendingMission) {
              engine.startMission(
                pendingMission,
                cur.stats.currentStreak,
                cur.discoveredLocationIds.includes(pendingMission.locationId),
              );
            }
          }
        },
        onError: (msg) => setLoadError(msg),
        onTelemetry: (next) => setTelemetry(next),
        onAtmosphere: (snap) => setAtmosphere(snap),
        onCameraModeChange: (mode) => setCameraMode(mode),
        onToggleHud: () => setHudHidden((h) => !h),
        onToggleMissionBoard: () => {
          setIsPaused(false);
          setShowInGameMap(false);
          setShowInGameMissions((open) => {
            const next = !open;
            engine.setPaused(next);
            return next;
          });
        },
        onToggleMap: () => {
          setIsPaused(false);
          setShowInGameMissions(false);
          setShowInGameMap((open) => {
            const next = !open;
            engine.setPaused(next);
            return next;
          });
        },
        onMissionSnapshot: (snap) => setMissionSnapshot(snap),
        onMissionComplete: (res) => {
          if (guestPlayerRef.current) {
            const idempotencyKey = `mis_done_${res.instanceId}_${crypto.randomUUID()}`;
            const curTelemetry = telemetryRef.current;
            void apiClient
              .completeMission(
                res.instanceId,
                {
                  succeeded: res.succeeded,
                  elapsedSec: res.elapsedSec,
                  bodyHealthPct: curTelemetry.bodyHealthPct,
                  cargoIntegrityPct: curTelemetry.cargoIntegrityPct,
                  failureReason: res.failureReason,
                },
                idempotencyKey,
              )
              .then((serverRes) => {
                const refreshedMissions = generateMissionBoard(
                  4,
                  (serverRes.profile.missionHistory ?? []).slice(0, 8).map((h) => h.templateKey),
                );
                applyServerProfile({
                  ...serverRes.profile,
                  availableMissions: refreshedMissions,
                });
                void apiClient.saveMissionBoard(refreshedMissions).catch(() => {});
                setMissionResultModal(serverRes.result);
              })
              .catch(() => {
                // Local fallback so UI never stalls on transient outage
                updateAndPersist((prev) => {
                  const rewardOutcome = awardMissionReward(prev, res);
                  const recentKeys = rewardOutcome.nextState.missionHistory
                    .slice(0, 8)
                    .map((h) => h.templateKey);
                  return {
                    ...rewardOutcome.nextState,
                    availableMissions: generateMissionBoard(4, recentKeys),
                  };
                });
                setMissionResultModal(res);
              });
            engine.setPaused(true);
            return;
          }

          updateAndPersist((prev) => {
            const rewardOutcome = awardMissionReward(prev, res);
            const recentKeys = rewardOutcome.nextState.missionHistory
              .slice(0, 8)
              .map((h) => h.templateKey);
            const refreshedMissions = generateMissionBoard(4, recentKeys);
            return {
              ...rewardOutcome.nextState,
              availableMissions: refreshedMissions,
            };
          });
          engine.setPaused(true);
          setMissionResultModal(res);
        },
        onDistanceDelta: (meters) => {
          if (guestPlayerRef.current) {
            distanceBufferMRef.current += meters;
            if (distanceBufferMRef.current >= 50) {
              const flushMeters = Math.min(4500, Math.round(distanceBufferMRef.current));
              distanceBufferMRef.current = Math.max(0, distanceBufferMRef.current - flushMeters);
              void apiClient.recordDistance(flushMeters).catch(() => {});
            }
          }
          updateAndPersist((prev) => ({
            ...prev,
            stats: {
              ...prev.stats,
              distanceDrivenKm: Number((prev.stats.distanceDrivenKm + meters / 1000).toFixed(3)),
            },
          }));
        },
        onPauseToggle: () => {
          if (showInGameMapRef.current) {
            setShowInGameMap(false);
            engine.setPaused(false);
            return;
          }
          if (showInGameMissionsRef.current) {
            setShowInGameMissions(false);
            engine.setPaused(false);
            return;
          }
          setIsPaused((prev) => {
            const next = !prev;
            engine.setPaused(next);
            return next;
          });
        },
      },
    );

    engineRef.current = engine;
    void engine.init();

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // Only re-initialize when entering/leaving driving mode or changing active rig
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, activeVehicle.id]);

  const handleSelectVehicle = (vehicleId: string) => {
    if (!saveState.ownedVehicleIds.includes(vehicleId)) {
      const target = getVehicleById(vehicleId);
      setShopFeedback(
        `${target.name} is locked. Unlock it for ${target.priceCoins.toLocaleString()} WILD COINS first.`,
      );
      return;
    }
    setShopFeedback(null);
    playUiClickSound(saveState.settings.audioMuted);
    updateAndPersist((prev) => ({
      ...prev,
      selectedVehicleId: vehicleId,
    }));
    if (guestPlayer) {
      void apiClient.updateSelection(vehicleId, saveState.selectedRegionId).catch(() => {});
    }
  };

  const handlePurchaseVehicle = (vehicleId: string) => {
    if (purchaseInFlightRef.current) return;
    const target = getVehicleById(vehicleId);

    if (guestPlayer) {
      purchaseInFlightRef.current = true;
      const idempotencyKey = `buy_${vehicleId}_${crypto.randomUUID()}`;
      setShopFeedback(`Verifying purchase of ${target.name} with server...`);
      void apiClient
        .purchaseVehicle(vehicleId, idempotencyKey)
        .then((res) => {
          playUiClickSound(saveState.settings.audioMuted);
          applyServerProfile(res.profile);
          setShopFeedback(`Unlocked ${target.name}! Verified & set as your active expedition vehicle.`);
        })
        .catch((err) => {
          setShopFeedback(
            err instanceof ApiError ? err.message : 'Unable to complete purchase.',
          );
        })
        .finally(() => {
          purchaseInFlightRef.current = false;
        });
      return;
    }

    const outcome = purchaseVehicle(saveState, target);
    if (!outcome.ok) {
      setShopFeedback(outcome.reason ?? 'Insufficient WILD COINS.');
      return;
    }
    playUiClickSound(saveState.settings.audioMuted);
    setShopFeedback(`Unlocked ${target.name}! Set as your active expedition vehicle.`);
    updateAndPersist((prev) => {
      const res = purchaseVehicle(prev, target);
      return res.nextState;
    });
  };

  const handleViewProfile = (vehicleId: string) => {
    setShopFeedback(null);
    setProfileVehicleId(vehicleId);
    setRoute('profile');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenGarage = (vehicleId?: string) => {
    setShopFeedback(null);
    if (vehicleId && saveState.ownedVehicleIds.includes(vehicleId)) {
      handleSelectVehicle(vehicleId);
    }
    setIsPlaying(false);
    setRoute('garage');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleUpdateCustomization = (vehicleId: string, nextCustom: VehicleCustomization) => {
    if (!saveState.ownedVehicleIds.includes(vehicleId)) return;
    setSaveState((prev) => ({
      ...prev,
      customizations: {
        ...prev.customizations,
        [vehicleId]: nextCustom,
      },
    }));
  };

  const handleSaveConfiguration = (vehicleId: string, nextCustom: VehicleCustomization) => {
    if (!saveState.ownedVehicleIds.includes(vehicleId)) return;
    updateAndPersist((prev) => ({
      ...prev,
      selectedVehicleId: vehicleId,
      customizations: {
        ...prev.customizations,
        [vehicleId]: nextCustom,
      },
    }));
    if (guestPlayer) {
      void apiClient.customizeVehicle(vehicleId, nextCustom, true).catch(() => {});
    }
  };

  const handleUpdateSettings = (nextSettings: GameSettings) => {
    updateAndPersist((prev) => ({
      ...prev,
      settings: nextSettings,
    }));
    if (guestPlayer) {
      void apiClient.updateSettings(nextSettings).catch(() => {});
    }
  };

  const handleResetAllData = () => {
    const fresh = createDefaultSaveState();
    setSaveState(fresh);
    void persistSaveState(fresh);
  };

  const handlePlayNow = (overrideVehicleId?: string) => {
    if (overrideVehicleId) {
      if (!saveState.ownedVehicleIds.includes(overrideVehicleId)) {
        const target = getVehicleById(overrideVehicleId);
        setShopFeedback(
          `Unlock ${target.name} (${target.priceCoins.toLocaleString()} WC) before deploying.`,
        );
        return;
      }
      handleSelectVehicle(overrideVehicleId);
    }
    setIsPlaying(true);
  };

  const handleAcceptAndStartMission = (mission: MissionDefinition) => {
    playUiClickSound(saveState.settings.audioMuted);
    updateAndPersist((prev) => ({
      ...prev,
      activeMissionId: mission.instanceId,
    }));
    if (guestPlayer) {
      void apiClient.acceptMission(mission).catch(() => {});
    }

    if (isPlaying && engineRef.current) {
      engineRef.current.startMission(
        mission,
        saveState.stats.currentStreak,
        saveState.discoveredLocationIds.includes(mission.locationId),
      );
      setShowInGameMissions(false);
      setIsPaused(false);
      engineRef.current.setPaused(false);
    } else {
      setIsPlaying(true);
    }
  };

  const handleCancelMission = useCallback(() => {
    updateAndPersist((prev) => ({
      ...prev,
      activeMissionId: null,
    }));
    if (guestPlayer) {
      void apiClient.cancelMission().catch(() => {});
    }
    engineRef.current?.cancelMission();
  }, [guestPlayer]);

  const handleRefreshMissions = () => {
    if (saveState.activeMissionId) return;
    playUiClickSound(saveState.settings.audioMuted);
    const recentKeys = saveState.missionHistory.slice(0, 8).map((m) => m.templateKey);
    const nextBoard = generateMissionBoard(4, recentKeys);
    updateAndPersist((prev) => ({
      ...prev,
      availableMissions: nextBoard,
    }));
    if (guestPlayer) {
      void apiClient.saveMissionBoard(nextBoard).catch(() => {});
    }
  };

  const handleToggleMuteInGame = useCallback(() => {
    updateAndPersist((prev) => {
      const nextMuted = !prev.settings.audioMuted;
      engineRef.current?.setAudioMuted(nextMuted);
      const nextSettings = { ...prev.settings, audioMuted: nextMuted };
      if (guestPlayer) {
        void apiClient.updateSettings(nextSettings).catch(() => {});
      }
      return { ...prev, settings: nextSettings };
    });
  }, [guestPlayer]);

  const handleToggleSteeringType = useCallback(() => {
    updateAndPersist((prev) => {
      const nextSettings: GameSettings = {
        ...prev.settings,
        steeringControlType:
          prev.settings.steeringControlType === 'buttons' ? 'wheel' : 'buttons',
      };
      if (guestPlayer) {
        void apiClient.updateSettings(nextSettings).catch(() => {});
      }
      return { ...prev, settings: nextSettings };
    });
  }, [guestPlayer]);

  const handleTouchInput = useCallback((partial: Partial<TouchVehicleControls>) => {
    engineRef.current?.setTouchInput(partial);
  }, []);

  const handleClearTouchInput = useCallback(() => {
    engineRef.current?.clearTouchInput();
  }, []);

  const handleHornChange = useCallback((active: boolean) => {
    engineRef.current?.setHornActive(active);
  }, []);

  const handleToggleHud = useCallback(() => setHudHidden((h) => !h), []);

  const handlePauseGame = useCallback(() => {
    engineRef.current?.setPaused(true);
    setIsPaused(true);
  }, []);

  const handleToggleCamera = useCallback(() => {
    const mode = engineRef.current?.toggleCameraMode();
    if (mode) setCameraMode(mode);
  }, []);

  const handleToggleDiffLock = useCallback(() => {
    engineRef.current?.toggleDiffLock();
  }, []);

  const handleSetDriveMode = useCallback((mode: DriveMode) => {
    engineRef.current?.setDriveMode(mode);
  }, []);

  const handleSetGearSelection = useCallback((mode: GearSelectionMode) => {
    engineRef.current?.setGearSelection(mode);
  }, []);

  const handleCycleGearSelection = useCallback(() => {
    engineRef.current?.cycleGearSelection();
  }, []);

  const handleToggleHeadlights = useCallback(() => {
    engineRef.current?.toggleHeadlights();
  }, []);

  const handleResetVehicle = useCallback(() => {
    engineRef.current?.resetVehicle(false);
  }, []);

  const handleRepairVehicle = useCallback(() => {
    engineRef.current?.repairVehicle();
  }, []);

  const handleOpenMissionBoard = useCallback(() => {
    engineRef.current?.setPaused(true);
    setShowInGameMissions(true);
  }, []);

  const handleOpenMap = useCallback(() => {
    engineRef.current?.setPaused(true);
    setShowInGameMap(true);
  }, []);

  const handleClearCustomWaypoint = useCallback(() => setCustomWaypoint(null), []);

  const handleToggleWinchMode = useCallback(() => {
    engineRef.current?.toggleWinchMode();
  }, []);

  const handleWinchAttachOrDetach = useCallback(() => {
    engineRef.current?.attachOrDetachWinch();
  }, []);

  const handleWinchCycleAnchor = useCallback(() => {
    engineRef.current?.cycleWinchAnchor(1);
  }, []);

  const handleWinchActionChange = useCallback((action: 'hold' | 'reel' | 'payout') => {
    engineRef.current?.setWinchAction(action);
  }, []);

  const showMobileControls =
    saveState.settings.touchControlsMode === 'always' ||
    (saveState.settings.touchControlsMode === 'auto' && deviceProfile.isTouchDevice);

  if (isPlaying) {
    return (
      <div className="driving-surface fixed inset-0 z-50 h-dvh w-screen overflow-hidden bg-[#101311]">
        <div ref={viewportRef} className="h-full w-full" />

        {!isEngineReady && (
          <LoadingScreen
            progress={loadProgress}
            stage={loadStage}
            vehicleName={activeVehicle.name}
            regionName="HIGHLAND PASS"
            error={loadError}
            onBack={() => setIsPlaying(false)}
          />
        )}

        {isEngineReady &&
          !isPaused &&
          !showInGameMissions &&
          !showInGameMap &&
          !missionResultModal &&
          (showMobileControls ? (
            <MobileDrivingHUD
              telemetry={telemetry}
              atmosphere={atmosphere}
              vehicleName={activeVehicle.shortName}
              cameraMode={cameraMode}
              isMuted={saveState.settings.audioMuted}
              hudHidden={hudHidden}
              wildCoins={saveState.wildCoins}
              missionSnapshot={missionSnapshot}
              customWaypoint={customWaypoint}
              discoveredLocationIds={saveState.discoveredLocationIds}
              deviceProfile={deviceProfile}
              steeringType={saveState.settings.steeringControlType}
              onToggleSteeringType={handleToggleSteeringType}
              onTouchInput={handleTouchInput}
              onClearTouchInput={handleClearTouchInput}
              onHornChange={handleHornChange}
              onToggleHud={handleToggleHud}
              onPause={handlePauseGame}
              onToggleCamera={handleToggleCamera}
              onToggleDiffLock={handleToggleDiffLock}
              onSetDriveMode={handleSetDriveMode}
              onSetGearSelection={handleSetGearSelection}
              onCycleGearSelection={handleCycleGearSelection}
              onToggleHeadlights={handleToggleHeadlights}
              onResetVehicle={handleResetVehicle}
              onRepairVehicle={handleRepairVehicle}
              onToggleMute={handleToggleMuteInGame}
              onOpenMissionBoard={handleOpenMissionBoard}
              onOpenMap={handleOpenMap}
              onClearCustomWaypoint={handleClearCustomWaypoint}
              onCancelMission={handleCancelMission}
              onToggleWinchMode={handleToggleWinchMode}
              onWinchAttachOrDetach={handleWinchAttachOrDetach}
              onWinchCycleAnchor={handleWinchCycleAnchor}
              onWinchActionChange={handleWinchActionChange}
            />
          ) : (
            <GameHUD
              telemetry={telemetry}
              atmosphere={atmosphere}
              vehicleName={activeVehicle.shortName}
              cameraMode={cameraMode}
              isMuted={saveState.settings.audioMuted}
              hudHidden={hudHidden}
              wildCoins={saveState.wildCoins}
              missionSnapshot={missionSnapshot}
              customWaypoint={customWaypoint}
              discoveredLocationIds={saveState.discoveredLocationIds}
              onToggleHud={handleToggleHud}
              onPause={handlePauseGame}
              onToggleCamera={handleToggleCamera}
              onToggleDiffLock={handleToggleDiffLock}
              onSetDriveMode={handleSetDriveMode}
              onToggleHeadlights={handleToggleHeadlights}
              onResetVehicle={handleResetVehicle}
              onRepairVehicle={handleRepairVehicle}
              onToggleMute={handleToggleMuteInGame}
              onOpenMissionBoard={handleOpenMissionBoard}
              onOpenMap={handleOpenMap}
              onClearCustomWaypoint={handleClearCustomWaypoint}
              onCancelMission={handleCancelMission}
              onToggleWinchMode={handleToggleWinchMode}
              onWinchAttachOrDetach={handleWinchAttachOrDetach}
              onWinchCycleAnchor={handleWinchCycleAnchor}
              onWinchActionChange={handleWinchActionChange}
            />
          ))}

        {isEngineReady && showInGameMissions && (
          <MissionBoard
            inGameOverlay
            missions={saveState.availableMissions}
            activeMissionId={saveState.activeMissionId}
            wildCoins={saveState.wildCoins}
            discoveredLocationIds={saveState.discoveredLocationIds}
            onAcceptAndStart={handleAcceptAndStartMission}
            onCancelActive={handleCancelMission}
            onRefreshBoard={handleRefreshMissions}
            onClose={() => {
              setShowInGameMissions(false);
              engineRef.current?.setPaused(false);
            }}
          />
        )}

        {isEngineReady && missionResultModal && (
          <MissionResultModal
            result={missionResultModal}
            updatedBalance={saveState.wildCoins}
            currentStreak={saveState.stats.currentStreak}
            onContinueDriving={() => {
              setMissionResultModal(null);
              engineRef.current?.setPaused(false);
            }}
            onOpenMissions={() => {
              setMissionResultModal(null);
              setShowInGameMissions(true);
            }}
            onOpenShop={() => {
              setMissionResultModal(null);
              setIsPlaying(false);
              setRoute('vehicles');
            }}
          />
        )}

        {isEngineReady && showInGameMap && (
          <MapModal
            playerPos={{
              x: telemetry.posX,
              z: telemetry.posZ,
              headingDeg: telemetry.headingDeg,
              altitudeM: telemetry.altitudeM,
              speedKmh: telemetry.speedKmh,
              locationLabel: telemetry.locationLabel,
            }}
            discoveredLocationIds={saveState.discoveredLocationIds}
            missionOverlay={
              missionSnapshot.active && missionSnapshot.mission
                ? {
                    active: true,
                    title: missionSnapshot.mission.title,
                    nextCheckpointLabel: missionSnapshot.nextCheckpointLabel,
                    nextCheckpointX: missionSnapshot.nextCheckpointX,
                    nextCheckpointZ: missionSnapshot.nextCheckpointZ,
                    distanceToNextM: missionSnapshot.distanceToNextM,
                  }
                : null
            }
            customWaypoint={customWaypoint}
            onSetCustomWaypoint={setCustomWaypoint}
            onClose={() => {
              setShowInGameMap(false);
              engineRef.current?.setPaused(false);
            }}
          />
        )}

        {isEngineReady && isPaused && !showInGameMissions && !showInGameMap && !missionResultModal && (
          <PauseMenu
            cameraMode={cameraMode}
            isMuted={saveState.settings.audioMuted}
            atmosphere={atmosphere}
            onCycleWeather={() => engineRef.current?.cycleWeather()}
            onCycleTimeOfDay={() => engineRef.current?.cycleTimeOfDay()}
            onResume={() => {
              engineRef.current?.setPaused(false);
              setIsPaused(false);
            }}
            onOpenMissions={() => {
              setIsPaused(false);
              setShowInGameMissions(true);
            }}
            onOpenMap={() => {
              setIsPaused(false);
              setShowInGameMap(true);
            }}
            onRepairVehicle={() => engineRef.current?.repairVehicle()}
            onToggleCamera={() => {
              const mode = engineRef.current?.toggleCameraMode();
              if (mode) setCameraMode(mode);
            }}
            onResetInPlace={() => engineRef.current?.resetVehicle(false)}
            onReturnToBasecamp={() => engineRef.current?.resetVehicle(true)}
            onToggleMute={handleToggleMuteInGame}
            onOpenGarage={() => handleOpenGarage(activeVehicle.id)}
            onExitToMenu={() => {
              setIsPlaying(false);
              setIsPaused(false);
              setRoute('home');
            }}
          />
        )}
      </div>
    );
  }

  const profileVehicle = getVehicleById(profileVehicleId);
  const profileCustomization =
    saveState.customizations[profileVehicle.id] ?? profileVehicle.defaultCustomization;

  return (
    <div className="min-h-screen w-full overflow-x-clip bg-[#101311] text-[#F3F4EF]">
      <NavigationBar
        activeRoute={route}
        activeVehicleName={activeVehicle.shortName}
        wildCoins={saveState.wildCoins}
        guestName={guestName}
        guestPlayer={guestPlayer}
        connectionState={connectionState}
        onNavigate={(nextRoute) => {
          setShopFeedback(null);
          setRoute(nextRoute);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onPlayNow={() => handlePlayNow()}
        onOpenLeaderboard={() => setShowLeaderboardModal(true)}
        onOpenPlayerModal={() => {
          setIsFirstTimePrompt(false);
          setShowPlayerModal(true);
        }}
      />

      <main id="main-content" className="scroll-mt-20">
        {route === 'home' && (
          <MainMenu
            activeVehicle={activeVehicle}
            activeCustomization={activeCustomization}
            wildCoins={saveState.wildCoins}
            ownedCount={saveState.ownedVehicleIds.length}
            totalVehicleCount={ALL_VEHICLES.length}
            stats={saveState.stats}
            onPlayNow={() => handlePlayNow()}
            onNavigate={(r) => {
              setShopFeedback(null);
              setRoute(r);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        )}

        {route === 'vehicles' && (
          <VehicleCollection
            selectedVehicleId={saveState.selectedVehicleId}
            ownedVehicleIds={saveState.ownedVehicleIds}
            wildCoins={saveState.wildCoins}
            customizations={saveState.customizations}
            shopFeedback={shopFeedback}
            onViewDetails={handleViewProfile}
            onSelectVehicle={handleSelectVehicle}
            onPurchaseVehicle={handlePurchaseVehicle}
            onOpenMissions={() => {
              setShopFeedback(null);
              setRoute('missions');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        )}

        {route === 'profile' && (
          <VehicleProfile
            vehicle={profileVehicle}
            customization={profileCustomization}
            isSelected={saveState.selectedVehicleId === profileVehicle.id}
            isOwned={saveState.ownedVehicleIds.includes(profileVehicle.id)}
            wildCoins={saveState.wildCoins}
            shopFeedback={shopFeedback}
            onBack={() => {
              setRoute('vehicles');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onSelectVehicle={handleSelectVehicle}
            onPurchaseVehicle={handlePurchaseVehicle}
            onOpenInGarage={(id) => handleOpenGarage(id)}
            onDriveNow={(id) => handlePlayNow(id)}
          />
        )}

        {route === 'missions' && (
          <MissionBoard
            missions={saveState.availableMissions}
            activeMissionId={saveState.activeMissionId}
            wildCoins={saveState.wildCoins}
            discoveredLocationIds={saveState.discoveredLocationIds}
            onAcceptAndStart={handleAcceptAndStartMission}
            onCancelActive={handleCancelMission}
            onRefreshBoard={handleRefreshMissions}
          />
        )}

        {route === 'garage' && (
          <VehicleGarage
            selectedVehicle={activeVehicle}
            customization={activeCustomization}
            ownedVehicleIds={saveState.ownedVehicleIds}
            wildCoins={saveState.wildCoins}
            totalCoinsEarned={saveState.totalCoinsEarned}
            discoveredLocationIds={saveState.discoveredLocationIds}
            missionHistory={saveState.missionHistory}
            stats={saveState.stats}
            shopFeedback={shopFeedback}
            onSelectVehicle={handleSelectVehicle}
            onPurchaseVehicle={handlePurchaseVehicle}
            onUpdateCustomization={handleUpdateCustomization}
            onSaveConfiguration={handleSaveConfiguration}
            onDriveThisBuild={() => handlePlayNow()}
          />
        )}

        {route === 'world' && (
          <WorldSelection
            selectedRegionId={saveState.selectedRegionId}
            discoveredLocationIds={saveState.discoveredLocationIds}
            customWaypoint={customWaypoint}
            onSetCustomWaypoint={setCustomWaypoint}
            onDeployRegion={(regionId) => {
              updateAndPersist((prev) => ({ ...prev, selectedRegionId: regionId }));
              handlePlayNow();
            }}
          />
        )}

        {route === 'settings' && (
          <SettingsPage
            settings={saveState.settings}
            displayName={guestPlayer?.displayName || guestName}
            onSaveDisplayName={handleSaveDisplayName}
            onUpdateSettings={handleUpdateSettings}
            onResetAllData={handleResetAllData}
          />
        )}
      </main>

      <PlayerNameModal
        isOpen={showPlayerModal}
        isFirstTimePrompt={isFirstTimePrompt}
        displayName={guestPlayer?.displayName || guestName}
        guestPlayer={guestPlayer}
        wildCoins={saveState.wildCoins}
        onSaveDisplayName={handleSaveDisplayName}
        onClose={() => setShowPlayerModal(false)}
      />

      <LeaderboardModal
        isOpen={showLeaderboardModal}
        currentUsername={guestPlayer?.displayName || guestName || null}
        currentPlayerHash={guestPlayer?.playerHash ?? null}
        onClose={() => setShowLeaderboardModal(false)}
      />
    </div>
  );
}
