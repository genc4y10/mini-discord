import { useState, useEffect, useRef, useCallback } from 'react';
import { io, type Socket } from 'socket.io-client';
import {
  Hash,
  Volume2,
  Plus,
  Settings,
  LogOut,
  Trash2,
  UserPlus,
  AtSign,
  X,
  MonitorUp,
  PhoneCall,
  Pencil,
  Palette,
  Gamepad2,
  Trophy,
  Spade,
  Target,
  Grid3X3,
  Zap,
} from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { Avatar } from './components/Avatar';
import { MessageArea } from './components/MessageArea';
import { VoiceBar, VoiceStage, type ScreenShareEntry } from './components/VoiceRoom';
import {
  ShareScreenModal,
  AudioSettingsModal,
  type AudioSettings,
  type ShareSourceMode,
} from './components/VoiceModals';
import {
  IncomingCallToast,
  OutgoingCallToast,
  CallStatusToast,
  MessageNotificationStack,
  type MessageToastItem,
} from './components/CallNotification';
import {
  ServerActionModal,
  CreateChannelModal,
  EditChannelModal,
  InviteModal,
  ProfileModal,
} from './components/Modals';
import { ThemeModal } from './components/ThemePicker';
import { GamesHub, type GamesSection } from './components/GamesHub';
import type { MiniGameTab } from './components/ChatIdleGames';
import type {
  ActiveGameClientState,
  GameLobbySummary,
  LeaderboardResponse,
  MiniGameId,
} from './lib/gameTypes';
import { applyTheme, getStoredThemeId, isValidThemeId, type ThemeId } from './lib/themes';
import {
  appendAppLog,
  loadPersistedSettings,
  savePersistedSettings,
  savePersistedSettingsAsync,
  type PendingVoiceResume,
} from './lib/settingsStore';
import { apiFetch } from './lib/api';
import type {
  Attachment,
  CallInvite,
  Channel,
  DmConversation,
  HealthInfo,
  IceServersResponse,
  Message,
  Reaction,
  ServerSummary,
  UserProfile,
  VoiceParticipant,
} from './types';

const FALLBACK_ICE_SERVERS: RTCIceServer[] = [
  {
    urls: [
      'stun:stun.l.google.com:19302',
      'stun:stun1.l.google.com:19302',
      'stun:stun2.l.google.com:19302',
      'stun:global.stun.twilio.com:3478',
    ],
  },
];

interface PeerMeta {
  makingOffer: boolean;
  ignoreOffer: boolean;
  iceRestartAttempts: number;
  iceRestartTimer: number | null;
  polite: boolean;
}

export default function App() {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [health, setHealth] = useState<HealthInfo | null>(null);

  const [servers, setServers] = useState<ServerSummary[]>([]);
  const [dmConversations, setDmConversations] = useState<DmConversation[]>([]);
  const [onlineUserIds, setOnlineUserIds] = useState<string[]>([]);
  const [voiceRooms, setVoiceRooms] = useState<Record<string, VoiceParticipant[]>>({});

  // View selection
  const [viewMode, setViewMode] = useState<'server' | 'dm' | 'games'>('server');
  const [selectedServerId, setSelectedServerId] = useState<string | null>(null);
  const [selectedChannelId, setSelectedChannelId] = useState<string | null>(null);
  const [activeVoiceChannelId, setActiveVoiceChannelId] = useState<string | null>(null);
  const [showVoiceStage, setShowVoiceStage] = useState(false);

  // Games & Leaderboard state
  const [gamesSection, setGamesSection] = useState<GamesSection>('lobbies');
  const [miniGameTab, setMiniGameTab] = useState<MiniGameTab>('reflex');
  const [gameLobbies, setGameLobbies] = useState<GameLobbySummary[]>([]);
  const [activeGameState, setActiveGameState] = useState<ActiveGameClientState | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardResponse | null>(null);
  const [loadingLeaderboard, setLoadingLeaderboard] = useState(false);
  const [gameError, setGameError] = useState('');

  // Messages for current channel
  const [messagesByChannel, setMessagesByChannel] = useState<Record<string, Message[]>>({});
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [typingByChannel, setTypingByChannel] = useState<Record<string, Record<string, string>>>({});
  const [unreadByChannel, setUnreadByChannel] = useState<Record<string, number>>({});

  // Voice media state
  const [muted, setMuted] = useState(false);
  const [deafened, setDeafened] = useState(false);
  const [micError, setMicError] = useState('');
  const [mySocketId, setMySocketId] = useState('');
  const [peerStates, setPeerStates] = useState<Record<string, RTCPeerConnectionState>>({});
  const [speakingSocketIds, setSpeakingSocketIds] = useState<string[]>([]);
  const [turnConfigured, setTurnConfigured] = useState(false);
  const [localScreenStream, setLocalScreenStream] = useState<MediaStream | null>(null);
  const [remoteScreenStreams, setRemoteScreenStreams] = useState<Record<string, MediaStream>>({});
  const [audioSettings, setAudioSettings] = useState<AudioSettings>(() => {
    try {
      const saved =
        localStorage.getItem('duman_audio_settings') ||
        localStorage.getItem('md_audio_settings');
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<AudioSettings>;
        return {
          outgoingVolume:
            typeof parsed.outgoingVolume === 'number'
              ? Math.max(0, Math.min(2, parsed.outgoingVolume))
              : 1,
          incomingVolume:
            typeof parsed.incomingVolume === 'number'
              ? Math.max(0, Math.min(2, parsed.incomingVolume))
              : 1,
          screenShareVolume:
            typeof parsed.screenShareVolume === 'number'
              ? Math.max(0, Math.min(1, parsed.screenShareVolume))
              : 0.45,
          duckScreenAudio:
            typeof parsed.duckScreenAudio === 'boolean' ? parsed.duckScreenAudio : true,
          inputDeviceId: typeof parsed.inputDeviceId === 'string' ? parsed.inputDeviceId : '',
          outputDeviceId: typeof parsed.outputDeviceId === 'string' ? parsed.outputDeviceId : '',
        };
      }
    } catch {
      // Ignore storage access errors
    }
    return {
      outgoingVolume: 1,
      incomingVolume: 1,
      screenShareVolume: 0.45,
      duckScreenAudio: true,
      inputDeviceId: '',
      outputDeviceId: '',
    };
  });

  // UI chrome
  const [showMembers, setShowMembers] = useState(true);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [mobileMembersOpen, setMobileMembersOpen] = useState(false);
  const [incomingCall, setIncomingCall] = useState<CallInvite | null>(null);
  const [outgoingCall, setOutgoingCall] = useState<CallInvite | null>(null);
  const [callNotice, setCallNotice] = useState<string>('');
  const [messageToasts, setMessageToasts] = useState<MessageToastItem[]>([]);
  const [themeId, setThemeId] = useState<ThemeId>(() => getStoredThemeId());
  const [modal, setModal] = useState<
    | null
    | { type: 'server' }
    | { type: 'channel'; defaultType: 'text' | 'voice' }
    | { type: 'edit-channel'; channel: Channel }
    | { type: 'invite' }
    | { type: 'profile' }
    | { type: 'theme' }
    | { type: 'share-screen' }
    | { type: 'audio-settings' }
  >(null);

  const [settingsLoaded, setSettingsLoaded] = useState(false);

  const settingsHydratedRef = useRef(false);
  const pendingVoiceRef = useRef<PendingVoiceResume | null>(null);
  const restoredNavRef = useRef<{
    lastServerId?: string | null;
    lastChannelId?: string | null;
    lastViewMode?: 'server' | 'dm';
  } | null>(null);

  const handleChangeTheme = useCallback((next: ThemeId) => {
    setThemeId(next);
    applyTheme(next);
    if (settingsHydratedRef.current) {
      savePersistedSettings({ themeId: next });
      appendAppLog('settings', `Tema değiştirildi: ${next}`);
    }
  }, []);

  const socketRef = useRef<Socket | null>(null);
  const serversRef = useRef<ServerSummary[]>([]);
  const dmConversationsRef = useRef<DmConversation[]>([]);
  const selectedChannelIdRef = useRef<string | null>(null);
  const showVoiceStageRef = useRef(false);
  const userRef = useRef<UserProfile | null>(null);
  const joinVoiceChannelRef = useRef<((channel: Channel) => Promise<void>) | null>(null);
  const callNoticeTimerRef = useRef<number | null>(null);
  const messageToastTimersRef = useRef<Map<string, number>>(new Map());
  const localStreamRef = useRef<MediaStream | null>(null);
  const rawMicStreamRef = useRef<MediaStream | null>(null);
  const micSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const micGainNodeRef = useRef<GainNode | null>(null);
  const micDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const localScreenStreamRef = useRef<MediaStream | null>(null);
  const screenSendersRef = useRef<Map<string, RTCRtpSender[]>>(new Map());
  const peerConnectionsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const peerMetaRef = useRef<Map<string, PeerMeta>>(new Map());
  const pendingIceCandidatesRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const signalQueuesRef = useRef<Map<string, Promise<void>>>(new Map());
  const peerScreenStreamIdsRef = useRef<Map<string, string>>(new Map());
  const peerVoiceStreamIdsRef = useRef<Map<string, string>>(new Map());
  const iceServersRef = useRef<RTCIceServer[]>(FALLBACK_ICE_SERVERS);
  const remoteAudioContainerRef = useRef<HTMLDivElement | null>(null);
  const remoteAudiosRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const remoteAudioTrackIdsRef = useRef<Map<string, string>>(new Map());
  const micUsingWebAudioRef = useRef(false);
  const remoteVoiceNodesRef = useRef<
    Map<
      string,
      {
        source: MediaStreamAudioSourceNode;
        analyser: AnalyserNode;
        gain: GainNode;
        data: Uint8Array<ArrayBuffer>;
      }
    >
  >(new Map());
  const remoteScreenAudioNodesRef = useRef<
    Map<string, { source: MediaStreamAudioSourceNode; gain: GainNode }>
  >(new Map());
  const lastSpeakingAtRef = useRef(0);
  const speakingLastAtRef = useRef<Map<string, number>>(new Map());
  const localMicAnalyserRef = useRef<{
    source: MediaStreamAudioSourceNode;
    analyser: AnalyserNode;
    data: Uint8Array<ArrayBuffer>;
    streamId: string;
  } | null>(null);
  const mySocketIdRef = useRef('');
  const mutedRef = useRef(false);
  const deafenedRef = useRef(false);
  const audioSettingsRef = useRef<AudioSettings>(audioSettings);
  const activeVoiceChannelIdRef = useRef<string | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const keepAliveOscRef = useRef<OscillatorNode | null>(null);

  const activeInputDeviceIdRef = useRef<string>('');

  const getMicAudioConstraints = useCallback((deviceId?: string): MediaTrackConstraints => {
    return {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      ...(deviceId ? { deviceId: { ideal: deviceId } } : {}),
    };
  }, []);

  const applyOutputDeviceSink = useCallback((deviceId: string) => {
    const sinkId = deviceId || 'default';
    for (const audio of remoteAudiosRef.current.values()) {
      const sinkEl = audio as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> };
      if (typeof sinkEl.setSinkId === 'function') {
        void sinkEl.setSinkId(sinkId).catch(() => {
          void sinkEl.setSinkId?.('').catch(() => undefined);
        });
      }
    }
    const ctx = audioCtxRef.current as (AudioContext & { setSinkId?: (id: string) => Promise<void> }) | null;
    if (ctx && ctx.state !== 'closed' && typeof ctx.setSinkId === 'function') {
      void ctx.setSinkId(sinkId === 'default' ? '' : sinkId).catch(() => undefined);
    }
  }, []);

  const syncAudioElementRouting = useCallback(() => {
    const ctxRunning = audioCtxRef.current?.state === 'running';
    const settings = audioSettingsRef.current;
    const isDeaf = deafenedRef.current;
    for (const [key, audio] of remoteAudiosRef.current.entries()) {
      const isScreen = key.endsWith(':screen');
      const hasWebAudioNode = isScreen
        ? remoteScreenAudioNodesRef.current.has(key)
        : remoteVoiceNodesRef.current.has(key);
      const usingWebAudio = hasWebAudioNode && ctxRunning;
      audio.muted = usingWebAudio ? true : isDeaf;
      if (!usingWebAudio) {
        audio.volume = Math.max(
          0,
          Math.min(1, isScreen ? settings.screenShareVolume : settings.incomingVolume)
        );
      }
      if (audio.paused && audio.srcObject) {
        void audio.play().catch(() => undefined);
      }
    }
    applyOutputDeviceSink(settings.outputDeviceId);
  }, [applyOutputDeviceSink]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    mySocketIdRef.current = mySocketId;
  }, [mySocketId]);

  useEffect(() => {
    deafenedRef.current = deafened;
    const ctx = audioCtxRef.current;
    const now = ctx?.currentTime ?? 0;
    for (const node of remoteVoiceNodesRef.current.values()) {
      node.gain.gain.setTargetAtTime(
        deafened ? 0 : audioSettingsRef.current.incomingVolume,
        now,
        0.03
      );
    }
    for (const node of remoteScreenAudioNodesRef.current.values()) {
      node.gain.gain.setTargetAtTime(
        deafened ? 0 : audioSettingsRef.current.screenShareVolume,
        now,
        0.03
      );
    }
    syncAudioElementRouting();
  }, [deafened, syncAudioElementRouting]);

  useEffect(() => {
    audioSettingsRef.current = audioSettings;
    try {
      localStorage.setItem('duman_audio_settings', JSON.stringify(audioSettings));
    } catch {
      // Ignore storage access errors
    }
    if (settingsHydratedRef.current) {
      savePersistedSettings({ audioSettings });
    }
    const ctx = audioCtxRef.current;
    const now = ctx?.currentTime ?? 0;
    if (micGainNodeRef.current) {
      micGainNodeRef.current.gain.setTargetAtTime(audioSettings.outgoingVolume, now, 0.03);
    }
    for (const node of remoteVoiceNodesRef.current.values()) {
      node.gain.gain.setTargetAtTime(
        deafenedRef.current ? 0 : audioSettings.incomingVolume,
        now,
        0.03
      );
    }
    for (const node of remoteScreenAudioNodesRef.current.values()) {
      node.gain.gain.setTargetAtTime(
        deafenedRef.current ? 0 : audioSettings.screenShareVolume,
        now,
        0.03
      );
    }
    syncAudioElementRouting();
  }, [audioSettings, syncAudioElementRouting]);

  useEffect(() => {
    activeVoiceChannelIdRef.current = activeVoiceChannelId;
  }, [activeVoiceChannelId]);

  const acquireWakeLock = useCallback(async () => {
    try {
      const nav = navigator as Navigator & {
        wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void>; addEventListener?: (t: string, cb: () => void) => void }> };
      };
      if (!nav.wakeLock || wakeLockRef.current || document.visibilityState !== 'visible') return;
      const sentinel = await nav.wakeLock.request('screen');
      wakeLockRef.current = sentinel;
      sentinel.addEventListener?.('release', () => {
        if (wakeLockRef.current === sentinel) wakeLockRef.current = null;
      });
    } catch {
      // Wake Lock may be unsupported or blocked by battery saver; safe to ignore
    }
  }, []);

  const releaseWakeLock = useCallback(() => {
    const sentinel = wakeLockRef.current;
    wakeLockRef.current = null;
    if (sentinel) {
      void sentinel.release().catch(() => undefined);
    }
  }, []);

  const startBackgroundAudioKeepAlive = useCallback(() => {
    // 1. iOS Safari 16.4+ Audio Session API: mark tab as two-way call so mic+speaker continue when locked
    try {
      const nav = navigator as Navigator & { audioSession?: { type: string } };
      if (nav.audioSession) {
        nav.audioSession.type = 'play-and-record';
      }
    } catch {
      // Unsupported browser; ignore
    }

    // 2. Keep an active silent AudioContext unlocked by user gesture so mobile OS keeps the audio thread running
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        gain.gain.value = 0.00001; // practically silent, prevents aggressive tab suspension
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        ctx.onstatechange = () => {
          syncAudioElementRouting();
        };
        audioCtxRef.current = ctx;
        keepAliveOscRef.current = osc;
      }
      if (audioCtxRef.current.state === 'suspended') {
        void audioCtxRef.current.resume().then(() => syncAudioElementRouting()).catch(() => undefined);
      }
    } catch {
      // Safe fallback if Web Audio API is blocked
    }
  }, [syncAudioElementRouting]);

  const stopBackgroundAudioKeepAlive = useCallback(() => {
    try {
      const nav = navigator as Navigator & { audioSession?: { type: string } };
      if (nav.audioSession) {
        nav.audioSession.type = 'auto';
      }
    } catch {
      // Unsupported browser; ignore
    }
    try {
      keepAliveOscRef.current?.stop();
      keepAliveOscRef.current?.disconnect();
    } catch {
      // Already stopped
    }
    keepAliveOscRef.current = null;
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
  }, []);

  // Capture ?invite=CODE from direct invite link and auto-join once authenticated
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const rawInvite = params.get('invite')?.trim().toUpperCase();
      if (rawInvite) {
        localStorage.setItem('duman_pending_invite', rawInvite);
        params.delete('invite');
        const nextSearch = params.toString();
        const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', nextUrl);
      }
    } catch {
      // Ignore URL/storage errors
    }

    apiFetch<HealthInfo>('/api/health')
      .then((h) => {
        setHealth(h);
        if (typeof h.turnConfigured === 'boolean') setTurnConfigured(h.turnConfigured);
      })
      .catch(() => undefined);

    apiFetch<{ token: string; user: UserProfile }>('/api/auth/me')
      .then((res) => {
        setToken(res.token);
        setUser(res.user);
      })
      .catch(() => undefined)
      .finally(() => setCheckingSession(false));
  }, []);

  // Hydrate theme, audio, layout, navigation, and pending voice lobby from persistent log file
  useEffect(() => {
    let active = true;
    void loadPersistedSettings().then(({ settings, source }) => {
      if (!active) return;
      if (settings.themeId && isValidThemeId(settings.themeId)) {
        setThemeId(settings.themeId);
        applyTheme(settings.themeId);
      }
      if (settings.audioSettings) {
        setAudioSettings({
          outgoingVolume: Math.max(0, Math.min(2, settings.audioSettings.outgoingVolume ?? 1)),
          incomingVolume: Math.max(0, Math.min(2, settings.audioSettings.incomingVolume ?? 1)),
          screenShareVolume: Math.max(0, Math.min(1, settings.audioSettings.screenShareVolume ?? 0.45)),
          duckScreenAudio:
            typeof settings.audioSettings.duckScreenAudio === 'boolean'
              ? settings.audioSettings.duckScreenAudio
              : true,
          inputDeviceId:
            typeof settings.audioSettings.inputDeviceId === 'string'
              ? settings.audioSettings.inputDeviceId
              : '',
          outputDeviceId:
            typeof settings.audioSettings.outputDeviceId === 'string'
              ? settings.audioSettings.outputDeviceId
              : '',
        });
      }
      if (typeof settings.showMembers === 'boolean') {
        setShowMembers(settings.showMembers);
      }
      restoredNavRef.current = {
        lastServerId: settings.lastServerId ?? null,
        lastChannelId: settings.lastChannelId ?? null,
        lastViewMode: settings.lastViewMode,
      };
      if (
        settings.pendingVoice &&
        typeof settings.pendingVoice.channelId === 'string' &&
        Date.now() - settings.pendingVoice.savedAt < 15 * 60 * 1000
      ) {
        pendingVoiceRef.current = settings.pendingVoice;
      } else if (settings.pendingVoice) {
        // Drop stale pending voice records older than 15 minutes
        savePersistedSettings({ pendingVoice: null });
      }
      settingsHydratedRef.current = true;
      setSettingsLoaded(true);
      appendAppLog(
        'app',
        `Ayarlar yüklendi (${source === 'desktop-log' ? 'kayıt dosyası' : 'tarayıcı'}).`
      );
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!settingsHydratedRef.current) return;
    savePersistedSettings({ showMembers });
  }, [showMembers]);

  useEffect(() => {
    if (!settingsHydratedRef.current || !token) return;
    if (viewMode === 'games') return;
    savePersistedSettings({
      lastServerId: selectedServerId,
      lastChannelId: selectedChannelId,
      lastViewMode: viewMode,
    });
  }, [selectedServerId, selectedChannelId, viewMode, token]);

  // Load workspace after auth
  const loadWorkspace = useCallback(async (authToken: string) => {
    const [srvRes, dmRes] = await Promise.all([
      apiFetch<{
        servers: ServerSummary[];
        onlineUserIds: string[];
        voiceRooms: Record<string, VoiceParticipant[]>;
      }>('/api/servers', { token: authToken }),
      apiFetch<{ conversations: DmConversation[] }>('/api/dm/conversations', { token: authToken }),
    ]);

    setServers(srvRes.servers);
    setOnlineUserIds(srvRes.onlineUserIds);
    setVoiceRooms(srvRes.voiceRooms);
    setDmConversations(dmRes.conversations);

    const restored = restoredNavRef.current;
    restoredNavRef.current = null;

    if (
      restored?.lastViewMode === 'dm' &&
      restored.lastChannelId &&
      dmRes.conversations.some((d) => d.channelId === restored.lastChannelId)
    ) {
      setViewMode('dm');
      setSelectedChannelId(restored.lastChannelId);
      if (srvRes.servers.length > 0) {
        const preferredServer =
          restored.lastServerId && srvRes.servers.some((s) => s.id === restored.lastServerId)
            ? restored.lastServerId
            : srvRes.servers[0].id;
        setSelectedServerId(preferredServer);
      }
      return;
    }

    if (srvRes.servers.length > 0) {
      const targetServer =
        (restored?.lastServerId && srvRes.servers.find((s) => s.id === restored.lastServerId)) ||
        srvRes.servers[0];

      setSelectedServerId((prev) => {
        if (prev && srvRes.servers.some((s) => s.id === prev)) return prev;
        return targetServer.id;
      });
      setSelectedChannelId((prev) => {
        if (prev) return prev;
        if (
          restored?.lastChannelId &&
          targetServer.channels.some((c) => c.id === restored.lastChannelId)
        ) {
          return restored.lastChannelId;
        }
        const firstText = targetServer.channels.find((c) => c.type === 'text');
        return firstText?.id ?? null;
      });
    }
  }, []);

  const refreshLeaderboard = useCallback(async () => {
    if (!token) return;
    setLoadingLeaderboard(true);
    try {
      const data = await apiFetch<LeaderboardResponse>('/api/games/leaderboard', { token });
      setLeaderboard(data);
    } catch {
      // Non-fatal leaderboard fetch failure
    } finally {
      setLoadingLeaderboard(false);
    }
  }, [token]);

  const handleSubmitMiniGameScore = useCallback(
    (game: MiniGameId, score: number, won = false) => {
      if (!token) return;
      void apiFetch('/api/games/score', {
        method: 'POST',
        token,
        body: JSON.stringify({ game, score, won }),
      }).catch(() => undefined);
    },
    [token]
  );

  const teardownMicPipeline = useCallback(() => {
    try {
      micSourceRef.current?.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    try {
      micGainNodeRef.current?.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    try {
      localMicAnalyserRef.current?.source.disconnect();
      localMicAnalyserRef.current?.analyser.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    localMicAnalyserRef.current = null;
    micSourceRef.current = null;
    micGainNodeRef.current = null;
    micDestRef.current = null;
    micUsingWebAudioRef.current = false;
    if (rawMicStreamRef.current) {
      for (const track of rawMicStreamRef.current.getTracks()) {
        track.stop();
      }
      rawMicStreamRef.current = null;
    }
    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getTracks()) {
        track.stop();
      }
      localStreamRef.current = null;
    }
  }, []);

  const fetchIceServers = useCallback(async (authToken: string) => {
    try {
      const res = await apiFetch<IceServersResponse>('/api/voice/ice-servers', { token: authToken });
      if (Array.isArray(res.iceServers) && res.iceServers.length > 0) {
        iceServersRef.current = res.iceServers;
        setTurnConfigured(Boolean(res.turnConfigured));
      }
    } catch {
      iceServersRef.current = FALLBACK_ICE_SERVERS;
    }
  }, []);

  const buildProcessedMicStream = useCallback((rawStream: MediaStream): MediaStream => {
    const wantsGain = Math.abs(audioSettingsRef.current.outgoingVolume - 1) > 0.01;
    try {
      const ctx = audioCtxRef.current;
      // Only route mic through Web Audio when AudioContext is actively running AND gain != 100%.
      // If AudioContext is suspended, a MediaStreamDestination transmits complete silence!
      if (ctx && ctx.state === 'running' && wantsGain) {
        try {
          micSourceRef.current?.disconnect();
          micGainNodeRef.current?.disconnect();
        } catch {
          // Ignore
        }
        const source = ctx.createMediaStreamSource(rawStream);
        const gain = ctx.createGain();
        gain.gain.value = audioSettingsRef.current.outgoingVolume;
        const dest = ctx.createMediaStreamDestination();
        source.connect(gain);
        gain.connect(dest);
        micSourceRef.current = source;
        micGainNodeRef.current = gain;
        micDestRef.current = dest;
        micUsingWebAudioRef.current = true;
        return dest.stream;
      }
    } catch {
      // Fallback to raw stream if Web Audio graph is unavailable
    }
    try {
      micSourceRef.current?.disconnect();
      micGainNodeRef.current?.disconnect();
    } catch {
      // Ignore
    }
    micSourceRef.current = null;
    micGainNodeRef.current = null;
    micDestRef.current = null;
    micUsingWebAudioRef.current = false;
    return rawStream;
  }, []);

  const disconnectRemoteAudioNodes = useCallback((key: string) => {
    const vNode = remoteVoiceNodesRef.current.get(key);
    if (vNode) {
      try {
        vNode.source.disconnect();
        vNode.analyser.disconnect();
        vNode.gain.disconnect();
      } catch {
        // Ignore
      }
      remoteVoiceNodesRef.current.delete(key);
    }
    const sNode = remoteScreenAudioNodesRef.current.get(key);
    if (sNode) {
      try {
        sNode.source.disconnect();
        sNode.gain.disconnect();
      } catch {
        // Ignore
      }
      remoteScreenAudioNodesRef.current.delete(key);
    }
  }, []);

  const flushPendingIceCandidates = useCallback(
    async (targetSocketId: string, pc: RTCPeerConnection) => {
      const queue = pendingIceCandidatesRef.current.get(targetSocketId);
      if (!queue || queue.length === 0 || !pc.remoteDescription) return;
      pendingIceCandidatesRef.current.delete(targetSocketId);
      for (const candidate of queue) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          // Ignore stale/invalid candidate during rollback
        }
      }
    },
    []
  );

  const sendOfferToPeer = useCallback(
    async (
      channelId: string,
      targetSocketId: string,
      pc: RTCPeerConnection,
      iceRestart = false
    ) => {
      const meta = peerMetaRef.current.get(targetSocketId);
      if (!meta || pc.connectionState === 'closed' || !socketRef.current?.connected) return;
      if (!iceRestart && (meta.makingOffer || pc.signalingState !== 'stable')) return;
      if (iceRestart && meta.makingOffer) return;

      try {
        meta.makingOffer = true;
        const offer = await pc.createOffer(iceRestart ? { iceRestart: true } : undefined);
        if (pc.signalingState === 'closed') return;
        if (!iceRestart && pc.signalingState !== 'stable') return;
        await pc.setLocalDescription(offer);
        if (pc.localDescription) {
          socketRef.current?.emit('voice:signal', {
            channelId,
            targetSocketId,
            signal: { type: 'offer', sdp: pc.localDescription },
          });
        }
      } catch {
        // Ignore transient offer collisions; perfect negotiation handles recovery
      } finally {
        meta.makingOffer = false;
      }
    },
    []
  );

  const tuneScreenVideoSender = useCallback((sender: RTCRtpSender) => {
    const track = sender.track;
    if (!track) return;
    try {
      const params = sender.getParameters();
      if (!params.encodings || params.encodings.length === 0) {
        params.encodings = [{}];
      }
      if (track.kind === 'video') {
        // Balanced preference avoids encoder keyframe storms / black-frame flickers
        // when screen video and loopback audio compete for upload bandwidth.
        params.encodings[0].maxBitrate = 1_800_000;
        params.encodings[0].maxFramerate = 30;
        (params.encodings[0] as RTCRtpEncodingParameters & { priority?: string; networkPriority?: string }).priority = 'medium';
        (params.encodings[0] as RTCRtpEncodingParameters & { priority?: string; networkPriority?: string }).networkPriority = 'medium';
        (params as RTCRtpSendParameters & { degradationPreference?: string }).degradationPreference =
          'balanced';
      } else if (track.kind === 'audio') {
        // Keep loopback system audio capped so music/game bursts don't starve video or voice.
        params.encodings[0].maxBitrate = 96_000;
        (params.encodings[0] as RTCRtpEncodingParameters & { priority?: string; networkPriority?: string }).priority = 'low';
        (params.encodings[0] as RTCRtpEncodingParameters & { priority?: string; networkPriority?: string }).networkPriority = 'low';
      }
      void sender.setParameters(params).catch(() => undefined);
    } catch {
      // Ignore browsers that restrict sender parameter overrides
    }
  }, []);

  const ensureLocalScreenTracksNegotiated = useCallback(
    (channelId: string, targetSocketId: string, pc: RTCPeerConnection) => {
      const screenStream = localScreenStreamRef.current;
      if (!screenStream || pc.connectionState === 'closed') return;
      const liveTracks = screenStream.getTracks().filter((t) => t.readyState === 'live');
      if (liveTracks.length === 0) return;

      const existingSenders = pc.getSenders();
      const recordedSenders = screenSendersRef.current.get(targetSocketId) ?? [];
      let needsRenegotiation = false;

      for (const track of liveTracks) {
        const matchSender = existingSenders.find((s) => s.track === track);
        if (!matchSender) {
          try {
            const added = pc.addTrack(track, screenStream);
            recordedSenders.push(added);
            tuneScreenVideoSender(added);
            needsRenegotiation = true;
          } catch {
            // Track may already be attached
          }
        } else {
          if (!recordedSenders.includes(matchSender)) {
            recordedSenders.push(matchSender);
          }
          tuneScreenVideoSender(matchSender);
          const transceiver = pc.getTransceivers().find((t) => t.sender === matchSender);
          if (
            !transceiver ||
            !transceiver.mid ||
            transceiver.direction === 'inactive' ||
            transceiver.direction === 'recvonly' ||
            transceiver.currentDirection === 'inactive' ||
            transceiver.currentDirection === 'recvonly'
          ) {
            if (transceiver && (transceiver.direction === 'inactive' || transceiver.direction === 'recvonly')) {
              transceiver.direction = 'sendonly';
            }
            needsRenegotiation = true;
          }
        }
      }

      if (recordedSenders.length > 0) {
        screenSendersRef.current.set(targetSocketId, recordedSenders);
      }

      if (needsRenegotiation) {
        const triggerOffer = () => {
          if (
            pc.connectionState === 'closed' ||
            !localScreenStreamRef.current ||
            activeVoiceChannelIdRef.current !== channelId
          ) {
            return;
          }
          if (pc.signalingState === 'stable') {
            void sendOfferToPeer(channelId, targetSocketId, pc, false);
          } else {
            window.setTimeout(() => {
              if (
                pc.connectionState !== 'closed' &&
                pc.signalingState === 'stable' &&
                localScreenStreamRef.current &&
                activeVoiceChannelIdRef.current === channelId
              ) {
                void sendOfferToPeer(channelId, targetSocketId, pc, false);
              }
            }, 350);
          }
        };
        triggerOffer();
      }
    },
    [sendOfferToPeer, tuneScreenVideoSender]
  );

  const replaceLocalAudioTrackOnPeers = useCallback(
    (newTrack: MediaStreamTrack, channelId?: string | null) => {
      for (const [targetSocketId, pc] of peerConnectionsRef.current.entries()) {
        if (pc.connectionState === 'closed') continue;
        const audioTransceiver = pc
          .getTransceivers()
          .find(
            (t) =>
              t.sender.track?.kind === 'audio' ||
              t.receiver.track?.kind === 'audio'
          );
        if (audioTransceiver) {
          const needsDirectionChange =
            audioTransceiver.direction === 'recvonly' ||
            audioTransceiver.direction === 'inactive';
          void audioTransceiver.sender.replaceTrack(newTrack).catch(() => undefined);
          if (needsDirectionChange) {
            audioTransceiver.direction = 'sendrecv';
            if (channelId) {
              void sendOfferToPeer(channelId, targetSocketId, pc, false);
            }
          }
        } else if (localStreamRef.current) {
          try {
            pc.addTrack(newTrack, localStreamRef.current);
            if (channelId) {
              void sendOfferToPeer(channelId, targetSocketId, pc, false);
            }
          } catch {
            // Ignore duplicate track errors
          }
        }
      }
    },
    [sendOfferToPeer]
  );

  // Switch seamlessly between raw mic (default 100%) and Web Audio gain pipeline when outgoing volume changes
  useEffect(() => {
    const raw = rawMicStreamRef.current;
    if (!raw || !activeVoiceChannelIdRef.current) return;
    if (!raw.getAudioTracks().some((t) => t.readyState === 'live')) return;
    const wantsGain = Math.abs(audioSettings.outgoingVolume - 1) > 0.01;
    const ctxRunning = audioCtxRef.current?.state === 'running';
    if (wantsGain && !ctxRunning && audioCtxRef.current?.state === 'suspended') {
      void audioCtxRef.current.resume().catch(() => undefined);
      return;
    }
    if (wantsGain && ctxRunning && !micUsingWebAudioRef.current) {
      const processed = buildProcessedMicStream(raw);
      for (const t of processed.getAudioTracks()) t.enabled = !mutedRef.current;
      localStreamRef.current = processed;
      const track = processed.getAudioTracks()[0];
      if (track) replaceLocalAudioTrackOnPeers(track, activeVoiceChannelIdRef.current);
    } else if (!wantsGain && micUsingWebAudioRef.current) {
      const processed = buildProcessedMicStream(raw);
      for (const t of processed.getAudioTracks()) t.enabled = !mutedRef.current;
      localStreamRef.current = processed;
      const track = processed.getAudioTracks()[0];
      if (track) replaceLocalAudioTrackOnPeers(track, activeVoiceChannelIdRef.current);
    }
  }, [audioSettings.outgoingVolume, buildProcessedMicStream, replaceLocalAudioTrackOnPeers]);

  // Switch active microphone device live while in a voice lobby
  useEffect(() => {
    const channelId = activeVoiceChannelIdRef.current;
    if (!channelId) {
      activeInputDeviceIdRef.current = audioSettings.inputDeviceId;
      return;
    }
    if (activeInputDeviceIdRef.current === audioSettings.inputDeviceId) return;
    activeInputDeviceIdRef.current = audioSettings.inputDeviceId;

    let cancelled = false;
    void navigator.mediaDevices
      .getUserMedia({ audio: getMicAudioConstraints(audioSettings.inputDeviceId) })
      .then((fresh) => {
        if (cancelled || activeVoiceChannelIdRef.current !== channelId) {
          for (const t of fresh.getTracks()) t.stop();
          return;
        }
        const prevRaw = rawMicStreamRef.current;
        rawMicStreamRef.current = fresh;
        for (const t of fresh.getAudioTracks()) {
          t.enabled = !mutedRef.current;
        }
        const processed = buildProcessedMicStream(fresh);
        for (const t of processed.getAudioTracks()) {
          t.enabled = !mutedRef.current;
        }
        localStreamRef.current = processed;
        const newTrack = processed.getAudioTracks()[0];
        if (newTrack) {
          replaceLocalAudioTrackOnPeers(newTrack, channelId);
        }
        if (prevRaw && prevRaw !== fresh) {
          for (const t of prevRaw.getTracks()) t.stop();
        }
      })
      .catch(() => {
        setMicError('Seçilen mikrofon açılamadı. Cihaz bağlantısını ve izinleri kontrol edin.');
      });

    return () => {
      cancelled = true;
    };
  }, [audioSettings.inputDeviceId, buildProcessedMicStream, getMicAudioConstraints, replaceLocalAudioTrackOnPeers]);

  const cleanupSinglePeer = useCallback(
    (targetSocketId: string) => {
      const meta = peerMetaRef.current.get(targetSocketId);
      if (meta?.iceRestartTimer) {
        window.clearTimeout(meta.iceRestartTimer);
      }
      peerMetaRef.current.delete(targetSocketId);
      pendingIceCandidatesRef.current.delete(targetSocketId);
      signalQueuesRef.current.delete(targetSocketId);
      screenSendersRef.current.delete(targetSocketId);
      peerScreenStreamIdsRef.current.delete(targetSocketId);
      peerVoiceStreamIdsRef.current.delete(targetSocketId);

      const pc = peerConnectionsRef.current.get(targetSocketId);
      if (pc) {
        pc.onconnectionstatechange = null;
        pc.oniceconnectionstatechange = null;
        pc.onicecandidate = null;
        pc.ontrack = null;
        pc.close();
        peerConnectionsRef.current.delete(targetSocketId);
      }

      for (const key of [targetSocketId, `${targetSocketId}:screen`]) {
        disconnectRemoteAudioNodes(key);
        remoteAudioTrackIdsRef.current.delete(key);
        const audio = remoteAudiosRef.current.get(key);
        if (audio) {
          audio.pause();
          audio.srcObject = null;
          audio.remove();
          remoteAudiosRef.current.delete(key);
        }
      }

      setRemoteScreenStreams((prev) => {
        if (!(targetSocketId in prev)) return prev;
        const next = { ...prev };
        delete next[targetSocketId];
        return next;
      });
      setPeerStates((prev) => {
        if (!(targetSocketId in prev)) return prev;
        const next = { ...prev };
        delete next[targetSocketId];
        return next;
      });
    },
    [disconnectRemoteAudioNodes]
  );

  // Cleanup WebRTC peers (keepLocalMedia=true allows seamless reconnect without dropping mic/screen)
  const cleanupVoicePeers = useCallback(
    (keepLocalMedia = false) => {
      const peerIds = new Set<string>([
        ...peerConnectionsRef.current.keys(),
        ...peerMetaRef.current.keys(),
      ]);
      for (const sid of peerIds) {
        cleanupSinglePeer(sid);
      }
      for (const key of Array.from(remoteVoiceNodesRef.current.keys())) {
        disconnectRemoteAudioNodes(key);
      }
      for (const key of Array.from(remoteScreenAudioNodesRef.current.keys())) {
        disconnectRemoteAudioNodes(key);
      }
      for (const audio of remoteAudiosRef.current.values()) {
        audio.pause();
        audio.srcObject = null;
        audio.remove();
      }
      remoteAudiosRef.current.clear();
      remoteAudioTrackIdsRef.current.clear();
      pendingIceCandidatesRef.current.clear();
      signalQueuesRef.current.clear();
      peerMetaRef.current.clear();
      screenSendersRef.current.clear();
      peerScreenStreamIdsRef.current.clear();
      peerVoiceStreamIdsRef.current.clear();
      setRemoteScreenStreams({});
      setPeerStates({});

      if (!keepLocalMedia) {
        if (localScreenStreamRef.current) {
          for (const track of localScreenStreamRef.current.getTracks()) {
            track.stop();
          }
          localScreenStreamRef.current = null;
        }
        setLocalScreenStream(null);
        teardownMicPipeline();
      }
    },
    [cleanupSinglePeer, disconnectRemoteAudioNodes, teardownMicPipeline]
  );

  const createPeerConnection = useCallback(
    (channelId: string, targetSocketId: string, initiator: boolean) => {
      const existing = peerConnectionsRef.current.get(targetSocketId);
      if (existing && existing.connectionState !== 'closed') return existing;
      if (existing) {
        cleanupSinglePeer(targetSocketId);
      }

      const pc = new RTCPeerConnection({
        iceServers: iceServersRef.current,
        iceCandidatePoolSize: 10,
        iceTransportPolicy: 'all',
      });

      const localSocketId = socketRef.current?.id ?? '';
      const meta: PeerMeta = {
        makingOffer: false,
        ignoreOffer: false,
        iceRestartAttempts: 0,
        iceRestartTimer: null,
        polite: localSocketId !== '' && localSocketId < targetSocketId,
      };
      peerMetaRef.current.set(targetSocketId, meta);
      peerConnectionsRef.current.set(targetSocketId, pc);
      setPeerStates((prev) => ({ ...prev, [targetSocketId]: 'new' }));

      // Always ensure an audio transceiver exists (sendrecv with mic, recvonly in listen-only mode)
      const localAudioTracks = localStreamRef.current?.getAudioTracks().filter((t) => t.readyState === 'live') ?? [];
      if (localAudioTracks.length > 0 && localStreamRef.current) {
        for (const track of localAudioTracks) {
          const voiceSender = pc.addTrack(track, localStreamRef.current);
          try {
            const params = voiceSender.getParameters();
            if (!params.encodings || params.encodings.length === 0) params.encodings = [{}];
            (params.encodings[0] as RTCRtpEncodingParameters & { priority?: string; networkPriority?: string }).priority = 'high';
            (params.encodings[0] as RTCRtpEncodingParameters & { priority?: string; networkPriority?: string }).networkPriority = 'high';
            void voiceSender.setParameters(params).catch(() => undefined);
          } catch {
            // Ignore browsers restricting audio sender priority
          }
        }
      } else {
        try {
          pc.addTransceiver('audio', { direction: 'recvonly' });
        } catch {
          // Ignore on older browsers
        }
      }

      if (localScreenStreamRef.current) {
        const liveScreenTracks = localScreenStreamRef.current.getTracks().filter((t) => t.readyState === 'live');
        if (liveScreenTracks.length > 0) {
          const senders: RTCRtpSender[] = [];
          for (const track of liveScreenTracks) {
            const sender = pc.addTrack(track, localScreenStreamRef.current);
            tuneScreenVideoSender(sender);
            senders.push(sender);
          }
          screenSendersRef.current.set(targetSocketId, senders);
        }
      }

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          socketRef.current?.emit('voice:signal', {
            channelId,
            targetSocketId,
            signal: { type: 'candidate', candidate: event.candidate.toJSON() },
          });
        }
      };

      pc.onicecandidateerror = () => {
        // Non-fatal STUN/TURN candidate probe failure
      };

      const attachAudioTrack = (track: MediaStreamTrack, isScreenAudio: boolean) => {
        const audioKey = isScreenAudio ? `${targetSocketId}:screen` : targetSocketId;
        const prevTrackId = remoteAudioTrackIdsRef.current.get(audioKey);
        if (prevTrackId === track.id && remoteAudiosRef.current.has(audioKey)) {
          return;
        }
        remoteAudioTrackIdsRef.current.set(audioKey, track.id);

        // Always isolate audio into its own audio-only MediaStream so loopback
        // audio playback and Web Audio nodes never touch the video track clock.
        const audioOnlyStream = new MediaStream([track]);

        let audio = remoteAudiosRef.current.get(audioKey);
        if (!audio) {
          audio = document.createElement('audio');
          audio.autoplay = true;
          audio.setAttribute('playsinline', 'true');
          remoteAudiosRef.current.set(audioKey, audio);
          if (remoteAudioContainerRef.current && !audio.isConnected) {
            remoteAudioContainerRef.current.appendChild(audio);
          }
        }
        audio.srcObject = audioOnlyStream;

        // Route incoming audio through Web Audio mixer for gain sliders & auto-ducking.
        // Only mute the <audio> element when AudioContext is actively running to prevent silence or echo.
        try {
          const ctx = audioCtxRef.current;
          if (ctx && ctx.state !== 'closed') {
            if (ctx.state === 'suspended') {
              void ctx.resume().then(() => syncAudioElementRouting()).catch(() => undefined);
            }
            disconnectRemoteAudioNodes(audioKey);
            const source = ctx.createMediaStreamSource(audioOnlyStream);
            const gain = ctx.createGain();
            if (isScreenAudio) {
              gain.gain.value = deafenedRef.current ? 0 : audioSettingsRef.current.screenShareVolume;
              source.connect(gain);
              gain.connect(ctx.destination);
              remoteScreenAudioNodesRef.current.set(audioKey, { source, gain });
            } else {
              const analyser = ctx.createAnalyser();
              analyser.fftSize = 256;
              gain.gain.value = deafenedRef.current ? 0 : audioSettingsRef.current.incomingVolume;
              source.connect(analyser);
              analyser.connect(gain);
              gain.connect(ctx.destination);
              remoteVoiceNodesRef.current.set(audioKey, {
                source,
                analyser,
                gain,
                data: new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount)),
              });
            }
          }
        } catch {
          // Safe fallback: direct <audio> playback remains active via syncAudioElementRouting
        }

        syncAudioElementRouting();
        void audio.play().catch(() => undefined);
      };

      pc.ontrack = (event) => {
        const stream = event.streams[0] ?? new MediaStream([event.track]);
        if (event.track.kind === 'video') {
          peerScreenStreamIdsRef.current.set(targetSocketId, stream.id);
          const incomingVideoTrack = event.track;
          // Store a dedicated video-only MediaStream so audio tracks arriving/mutating
          // on the same stream never recreate or flicker the <video> element.
          setRemoteScreenStreams((prev) => {
            const existing = prev[targetSocketId];
            if (existing?.getVideoTracks()[0]?.id === incomingVideoTrack.id) {
              return prev;
            }
            return { ...prev, [targetSocketId]: new MediaStream([incomingVideoTrack]) };
          });
          incomingVideoTrack.onended = () => {
            setRemoteScreenStreams((prev) => {
              const current = prev[targetSocketId];
              if (!current || current.getVideoTracks()[0]?.id !== incomingVideoTrack.id) return prev;
              const next = { ...prev };
              delete next[targetSocketId];
              return next;
            });
          };
          stream.onremovetrack = (ev) => {
            if (ev.track.id === incomingVideoTrack.id && stream.getVideoTracks().length === 0) {
              setRemoteScreenStreams((prev) => {
                const current = prev[targetSocketId];
                if (!current || current.getVideoTracks()[0]?.id !== incomingVideoTrack.id) return prev;
                const next = { ...prev };
                delete next[targetSocketId];
                return next;
              });
            }
          };
          return;
        }

        const knownScreenId = peerScreenStreamIdsRef.current.get(targetSocketId);
        const knownVoiceId = peerVoiceStreamIdsRef.current.get(targetSocketId);
        const isScreenAudio =
          stream.getVideoTracks().length > 0 ||
          Boolean(knownScreenId && stream.id === knownScreenId) ||
          Boolean(knownVoiceId && stream.id !== knownVoiceId);

        if (!isScreenAudio) {
          peerVoiceStreamIdsRef.current.set(targetSocketId, stream.id);
        }

        attachAudioTrack(event.track, isScreenAudio);
      };

      const scheduleIceRestart = (reason: 'failed' | 'disconnected') => {
        const currentMeta = peerMetaRef.current.get(targetSocketId);
        if (!currentMeta || pc.connectionState === 'closed' || !socketRef.current?.connected) return;
        if (currentMeta.iceRestartTimer) return;
        if (currentMeta.iceRestartAttempts >= 3) return;

        // Slight stagger between polite/impolite peers so both don't restart simultaneously
        const baseDelay = reason === 'failed' ? 600 : 3000;
        const jitter = currentMeta.polite ? 800 : 0;
        currentMeta.iceRestartTimer = window.setTimeout(() => {
          currentMeta.iceRestartTimer = null;
          if (pc.connectionState === 'closed') return;
          if (
            pc.connectionState === 'connected' ||
            pc.iceConnectionState === 'connected' ||
            pc.iceConnectionState === 'completed'
          ) {
            currentMeta.iceRestartAttempts = 0;
            return;
          }
          currentMeta.iceRestartAttempts += 1;
          void sendOfferToPeer(channelId, targetSocketId, pc, true);
        }, baseDelay + jitter);
      };

      const handleStateChange = () => {
        const connState = pc.connectionState;
        const iceState = pc.iceConnectionState;
        const effectiveState: RTCPeerConnectionState =
          connState === 'connected' || iceState === 'connected' || iceState === 'completed'
            ? 'connected'
            : connState === 'failed' || iceState === 'failed'
              ? 'failed'
              : connState === 'disconnected' || iceState === 'disconnected'
                ? 'disconnected'
                : connState === 'closed' || iceState === 'closed'
                  ? 'closed'
                  : 'connecting';

        setPeerStates((prev) =>
          prev[targetSocketId] === effectiveState ? prev : { ...prev, [targetSocketId]: effectiveState }
        );

        const currentMeta = peerMetaRef.current.get(targetSocketId);
        if (effectiveState === 'connected') {
          if (currentMeta?.iceRestartTimer) {
            window.clearTimeout(currentMeta.iceRestartTimer);
            currentMeta.iceRestartTimer = null;
          }
          if (currentMeta) currentMeta.iceRestartAttempts = 0;
          syncAudioElementRouting();
          ensureLocalScreenTracksNegotiated(channelId, targetSocketId, pc);
        } else if (effectiveState === 'failed') {
          scheduleIceRestart('failed');
        } else if (effectiveState === 'disconnected') {
          scheduleIceRestart('disconnected');
        }
      };

      pc.onconnectionstatechange = handleStateChange;
      pc.oniceconnectionstatechange = handleStateChange;

      if (initiator) {
        void sendOfferToPeer(channelId, targetSocketId, pc, false);
      }

      return pc;
    },
    [
      cleanupSinglePeer,
      disconnectRemoteAudioNodes,
      ensureLocalScreenTracksNegotiated,
      sendOfferToPeer,
      syncAudioElementRouting,
      tuneScreenVideoSender,
    ]
  );

  // Connect Socket.io when authenticated
  useEffect(() => {
    if (!token) return;
    void loadWorkspace(token);
    void fetchIceServers(token);

    const socket = io({
      auth: { token },
      withCredentials: true,
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
    });
    socketRef.current = socket;

    const ensureMicAlive = async () => {
      const currentRaw = rawMicStreamRef.current;
      const hasLiveRaw = currentRaw && currentRaw.getAudioTracks().some((t) => t.readyState === 'live');
      if (hasLiveRaw) return;
      try {
        const freshRaw = await navigator.mediaDevices.getUserMedia({
          audio: getMicAudioConstraints(audioSettingsRef.current.inputDeviceId),
        });
        rawMicStreamRef.current = freshRaw;
        for (const track of freshRaw.getAudioTracks()) {
          track.enabled = !mutedRef.current;
          track.onended = () => {
            if (activeVoiceChannelIdRef.current) {
              void ensureMicAlive();
            }
          };
        }
        const processed = buildProcessedMicStream(freshRaw);
        for (const track of processed.getAudioTracks()) {
          track.enabled = !mutedRef.current;
        }
        localStreamRef.current = processed;
        const newTrack = processed.getAudioTracks()[0];
        if (newTrack) {
          replaceLocalAudioTrackOnPeers(newTrack, activeVoiceChannelIdRef.current);
        }
      } catch {
        // Keep user connected in listen-only mode if mic cannot be re-acquired automatically
      }
    };

    let hasConnectedOnce = false;
    socket.on('connect', () => {
      setMySocketId(socket.id ?? '');
      if (hasConnectedOnce && activeVoiceChannelIdRef.current) {
        const voiceChannelId = activeVoiceChannelIdRef.current;
        void fetchIceServers(token);
        // Only prune dead/failed peer connections; keep live WebRTC background audio intact
        for (const [sid, pc] of Array.from(peerConnectionsRef.current.entries())) {
          if (pc.connectionState === 'closed' || pc.connectionState === 'failed') {
            cleanupSinglePeer(sid);
          }
        }
        void ensureMicAlive().finally(() => {
          const screenActive = Boolean(
            localScreenStreamRef.current &&
              localScreenStreamRef.current.getVideoTracks().some((t) => t.readyState === 'live')
          );
          socket.emit('voice:join', {
            channelId: voiceChannelId,
            muted: mutedRef.current,
            deafened: deafenedRef.current,
            screenSharing: screenActive,
            screenStreamId: screenActive ? localScreenStreamRef.current?.id ?? null : null,
          });
        });
      }
      hasConnectedOnce = true;
    });

    const handleUserGestureUnlock = () => {
      if (!activeVoiceChannelIdRef.current) return;
      if (audioCtxRef.current?.state === 'suspended') {
        void audioCtxRef.current.resume().then(() => syncAudioElementRouting()).catch(() => undefined);
      } else {
        syncAudioElementRouting();
      }
    };

    const handleResumeFromBackground = () => {
      if (!activeVoiceChannelIdRef.current) return;
      if (audioCtxRef.current?.state === 'suspended') {
        void audioCtxRef.current.resume().then(() => syncAudioElementRouting()).catch(() => undefined);
      }
      syncAudioElementRouting();
      if (document.visibilityState === 'visible') {
        if (!socket.connected) {
          socket.connect();
        }
        void acquireWakeLock();
        void ensureMicAlive();
      }
    };

    const handleOnline = () => {
      if (!socket.connected) {
        socket.connect();
      }
    };

    document.addEventListener('visibilitychange', handleResumeFromBackground);
    window.addEventListener('pageshow', handleResumeFromBackground);
    window.addEventListener('online', handleOnline);
    window.addEventListener('pointerdown', handleUserGestureUnlock);
    window.addEventListener('keydown', handleUserGestureUnlock);

    socket.on('presence:update', (payload: { onlineUserIds: string[] }) => {
      setOnlineUserIds(payload.onlineUserIds);
    });

    socket.on('voice:snapshot', (payload: { rooms: Record<string, VoiceParticipant[]> }) => {
      setVoiceRooms(payload.rooms);
    });

    socket.on('games:lobbies', (payload: { lobbies: GameLobbySummary[] }) => {
      setGameLobbies(Array.isArray(payload?.lobbies) ? payload.lobbies : []);
    });

    socket.on('games:state', (payload: ActiveGameClientState) => {
      setActiveGameState(payload);
      setGameError('');
    });

    socket.on('games:leaderboard-updated', (payload: LeaderboardResponse) => {
      if (payload && payload.games && payload.overall) {
        setLeaderboard(payload);
      }
    });

    socket.on('voice:update', (payload: { channelId: string; participants: VoiceParticipant[] }) => {
      setVoiceRooms((prev) => {
        const next = { ...prev };
        if (payload.participants.length === 0) {
          delete next[payload.channelId];
        } else {
          next[payload.channelId] = payload.participants;
        }
        return next;
      });
      if (activeVoiceChannelIdRef.current === payload.channelId) {
        const activeSharers = new Set(
          payload.participants.filter((p) => p.screenSharing).map((p) => p.socketId)
        );
        for (const p of payload.participants) {
          if (p.screenSharing && p.screenStreamId) {
            peerScreenStreamIdsRef.current.set(p.socketId, p.screenStreamId);
          } else if (!p.screenSharing) {
            peerScreenStreamIdsRef.current.delete(p.socketId);
          }
        }
        setRemoteScreenStreams((prev) => {
          let changed = false;
          const next: Record<string, MediaStream> = {};
          for (const [sid, stream] of Object.entries(prev)) {
            if (activeSharers.has(sid)) {
              next[sid] = stream;
            } else {
              changed = true;
            }
          }
          return changed ? next : prev;
        });
      }
    });

    socket.on('voice:peers', (payload: { channelId: string; peers: VoiceParticipant[] }) => {
      for (const peer of payload.peers) {
        if (peer.socketId === socket.id) continue;
        if (peer.screenSharing && peer.screenStreamId) {
          peerScreenStreamIdsRef.current.set(peer.socketId, peer.screenStreamId);
        }
        const existing = peerConnectionsRef.current.get(peer.socketId);
        if (!existing || existing.connectionState === 'closed' || existing.connectionState === 'failed') {
          createPeerConnection(payload.channelId, peer.socketId, true);
        } else {
          ensureLocalScreenTracksNegotiated(payload.channelId, peer.socketId, existing);
        }
      }
    });

    socket.on('voice:peer-joined', (payload: { channelId: string; peer: VoiceParticipant }) => {
      if (!payload?.peer?.socketId || payload.peer.socketId === socket.id) return;
      if (activeVoiceChannelIdRef.current !== payload.channelId) return;
      if (!localScreenStreamRef.current) return;
      const pc = createPeerConnection(payload.channelId, payload.peer.socketId, false);
      window.setTimeout(() => {
        ensureLocalScreenTracksNegotiated(payload.channelId, payload.peer.socketId, pc);
      }, 450);
    });

    socket.on(
      'voice:signal',
      (payload: {
        channelId: string;
        fromSocketId: string;
        signal: { type: string; sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit };
      }) => {
        if (!payload?.fromSocketId || payload.fromSocketId === socket.id || !payload.signal) return;
        const fromId = payload.fromSocketId;
        const prevQueue = signalQueuesRef.current.get(fromId) ?? Promise.resolve();
        const nextTask = prevQueue
          .catch(() => undefined)
          .then(async () => {
            const pc = createPeerConnection(payload.channelId, fromId, false);
            const meta = peerMetaRef.current.get(fromId);
            if (!meta || pc.connectionState === 'closed') return;

            if (payload.signal.type === 'offer' && payload.signal.sdp) {
              const offerCollision = meta.makingOffer || pc.signalingState !== 'stable';
              meta.ignoreOffer = !meta.polite && offerCollision;
              if (meta.ignoreOffer) return;

              try {
                if (offerCollision) {
                  await pc.setLocalDescription({ type: 'rollback' });
                }
              } catch {
                // Continue; setRemoteDescription handles rollback on modern browsers
              }
              await pc.setRemoteDescription(new RTCSessionDescription(payload.signal.sdp));
              await flushPendingIceCandidates(fromId, pc);
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              if (pc.localDescription) {
                socket.emit('voice:signal', {
                  channelId: payload.channelId,
                  targetSocketId: fromId,
                  signal: { type: 'answer', sdp: pc.localDescription },
                });
              }
              // Late joiners send an audio-only initial offer, so if we are currently
              // sharing our screen, immediately renegotiate to push the video track.
              ensureLocalScreenTracksNegotiated(payload.channelId, fromId, pc);
            } else if (payload.signal.type === 'answer' && payload.signal.sdp) {
              if (pc.signalingState !== 'have-local-offer') return;
              await pc.setRemoteDescription(new RTCSessionDescription(payload.signal.sdp));
              await flushPendingIceCandidates(fromId, pc);
            } else if (payload.signal.type === 'candidate' && payload.signal.candidate) {
              if (!pc.remoteDescription) {
                const list = pendingIceCandidatesRef.current.get(fromId) ?? [];
                list.push(payload.signal.candidate);
                if (list.length > 60) list.shift();
                pendingIceCandidatesRef.current.set(fromId, list);
                return;
              }
              try {
                await pc.addIceCandidate(new RTCIceCandidate(payload.signal.candidate));
              } catch {
                if (!meta.ignoreOffer) {
                  // Ignore late/incompatible candidate cleanly
                }
              }
            }
          })
          .catch(() => undefined);
        signalQueuesRef.current.set(fromId, nextTask);
      }
    );

    socket.on('voice:peer-left', (payload: { socketId: string }) => {
      cleanupSinglePeer(payload.socketId);
    });

    const playMessageChime = () => {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = audioCtxRef.current && audioCtxRef.current.state === 'running'
          ? audioCtxRef.current
          : new AudioCtx();
        const shouldClose = ctx !== audioCtxRef.current;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(880, ctx.currentTime);
        gain.gain.setValueAtTime(0.0001, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.04, ctx.currentTime + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.14);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.16);
        if (shouldClose) {
          window.setTimeout(() => {
            void ctx.close().catch(() => undefined);
          }, 220);
        }
      } catch {
        // Ignore audio playback errors
      }
    };

    socket.on('message:new', (payload: { message: Message; isDm?: boolean }) => {
      const msg = payload.message;
      setMessagesByChannel((prev) => {
        const list = prev[msg.channelId] ?? [];
        if (list.some((item) => item.id === msg.id)) return prev; // idempotent
        return { ...prev, [msg.channelId]: [...list, msg] };
      });
      if (payload.isDm) {
        void apiFetch<{ conversations: DmConversation[] }>('/api/dm/conversations', { token })
          .then((res) => setDmConversations(res.conversations))
          .catch(() => undefined);
      }

      const myId = userRef.current?.id;
      if (!myId || msg.authorId === myId || msg.isSystem) return;

      const isWindowFocused = document.visibilityState === 'visible' && document.hasFocus();
      const isViewingChannel = showVoiceStageRef.current
        ? activeVoiceChannelIdRef.current === msg.channelId
        : selectedChannelIdRef.current === msg.channelId;

      if (isWindowFocused && isViewingChannel) return;

      if (!isViewingChannel) {
        setUnreadByChannel((prev) => ({
          ...prev,
          [msg.channelId]: (prev[msg.channelId] ?? 0) + 1,
        }));
      }

      let channelLabel = payload.isDm ? 'Özel Mesaj' : 'Kanal';
      if (!payload.isDm) {
        for (const s of serversRef.current) {
          const ch = s.channels.find((c) => c.id === msg.channelId);
          if (ch) {
            channelLabel = ch.type === 'voice' ? `🔊 ${ch.name}` : `#${ch.name}`;
            break;
          }
        }
      }

      const preview =
        msg.content?.trim() || (msg.attachment ? `📎 ${msg.attachment.name}` : 'Yeni mesaj');

      const toast: MessageToastItem = {
        id: msg.id,
        channelId: msg.channelId,
        isDm: Boolean(payload.isDm),
        authorName: msg.authorName,
        authorColor: msg.authorColor,
        channelLabel,
        preview,
      };

      setMessageToasts((prev) => {
        if (prev.some((t) => t.id === msg.id)) return prev;
        const next = [...prev, toast];
        return next.length > 3 ? next.slice(next.length - 3) : next;
      });

      const existingTimer = messageToastTimersRef.current.get(msg.id);
      if (existingTimer) window.clearTimeout(existingTimer);
      const timerId = window.setTimeout(() => {
        messageToastTimersRef.current.delete(msg.id);
        setMessageToasts((prev) => prev.filter((t) => t.id !== msg.id));
      }, 5500);
      messageToastTimersRef.current.set(msg.id, timerId);

      playMessageChime();

      const desktopBridge = (
        window as unknown as {
          desktopApp?: {
            notifyMessage?: (p: {
              title: string;
              body: string;
              channelId: string;
              isDm: boolean;
            }) => void;
          };
        }
      ).desktopApp;

      if (desktopBridge?.notifyMessage) {
        desktopBridge.notifyMessage({
          title: payload.isDm ? msg.authorName : `${msg.authorName} · ${channelLabel}`,
          body: preview,
          channelId: msg.channelId,
          isDm: Boolean(payload.isDm),
        });
      } else if (
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted' &&
        document.visibilityState !== 'visible'
      ) {
        try {
          const n = new Notification(
            payload.isDm ? msg.authorName : `${msg.authorName} · ${channelLabel}`,
            { body: preview, icon: '/pwa-192x192.png' }
          );
          n.onclick = () => {
            window.focus();
            n.close();
          };
        } catch {
          // Ignore browser notification restrictions
        }
      }
    });

    socket.on('message:updated', (payload: { message: Message }) => {
      const msg = payload.message;
      setMessagesByChannel((prev) => {
        const list = prev[msg.channelId];
        if (!list) return prev;
        return { ...prev, [msg.channelId]: list.map((m) => (m.id === msg.id ? msg : m)) };
      });
    });

    socket.on('message:deleted', (payload: { channelId: string; messageId: string }) => {
      setMessagesByChannel((prev) => {
        const list = prev[payload.channelId];
        if (!list) return prev;
        return { ...prev, [payload.channelId]: list.filter((m) => m.id !== payload.messageId) };
      });
    });

    socket.on(
      'message:reaction',
      (payload: { channelId: string; messageId: string; reactions: Reaction[] }) => {
        setMessagesByChannel((prev) => {
          const list = prev[payload.channelId];
          if (!list) return prev;
          return {
            ...prev,
            [payload.channelId]: list.map((m) =>
              m.id === payload.messageId ? { ...m, reactions: payload.reactions } : m
            ),
          };
        });
      }
    );

    socket.on(
      'typing:update',
      (payload: { channelId: string; userId: string; displayName: string; isTyping: boolean }) => {
        setTypingByChannel((prev) => {
          const channelMap = { ...(prev[payload.channelId] ?? {}) };
          if (payload.isTyping) {
            channelMap[payload.userId] = payload.displayName;
          } else {
            delete channelMap[payload.userId];
          }
          return { ...prev, [payload.channelId]: channelMap };
        });
      }
    );

    socket.on('channel:created', (payload: { channel: Channel }) => {
      const ch = payload.channel;
      if (!ch.serverId) return;
      setServers((prev) =>
        prev.map((s) =>
          s.id === ch.serverId && !s.channels.some((c) => c.id === ch.id)
            ? { ...s, channels: [...s.channels, ch] }
            : s
        )
      );
    });

    socket.on('channel:updated', (payload: { channel: Channel }) => {
      const ch = payload.channel;
      if (!ch.serverId) return;
      setServers((prev) =>
        prev.map((s) =>
          s.id === ch.serverId
            ? { ...s, channels: s.channels.map((c) => (c.id === ch.id ? ch : c)) }
            : s
        )
      );
    });

    socket.on('channel:cleared', (payload: { channelId: string }) => {
      if (!payload?.channelId) return;
      setMessagesByChannel((prev) => {
        if (!prev[payload.channelId]?.length) return prev;
        return { ...prev, [payload.channelId]: [] };
      });
      setTypingByChannel((prev) => {
        if (!(payload.channelId in prev)) return prev;
        const next = { ...prev };
        delete next[payload.channelId];
        return next;
      });
      setUnreadByChannel((prev) => {
        if (!(payload.channelId in prev)) return prev;
        const next = { ...prev };
        delete next[payload.channelId];
        return next;
      });
    });

    socket.on('channel:deleted', (payload: { serverId: string; channelId: string }) => {
      setServers((prev) =>
        prev.map((s) =>
          s.id === payload.serverId
            ? { ...s, channels: s.channels.filter((c) => c.id !== payload.channelId) }
            : s
        )
      );
      setSelectedChannelId((cur) => (cur === payload.channelId ? null : cur));
      if (activeVoiceChannelIdRef.current === payload.channelId) {
        releaseWakeLock();
        stopBackgroundAudioKeepAlive();
        cleanupVoicePeers();
        setActiveVoiceChannelId(null);
        setShowVoiceStage(false);
      }
      setMessagesByChannel((prev) => {
        if (!(payload.channelId in prev)) return prev;
        const next = { ...prev };
        delete next[payload.channelId];
        return next;
      });
      setUnreadByChannel((prev) => {
        if (!(payload.channelId in prev)) return prev;
        const next = { ...prev };
        delete next[payload.channelId];
        return next;
      });
    });

    socket.on('server:member_joined', (payload: { serverId: string; member: UserProfile }) => {
      setServers((prev) =>
        prev.map((s) =>
          s.id === payload.serverId && !s.members.some((m) => m.id === payload.member.id)
            ? { ...s, members: [...s.members, payload.member], memberIds: [...s.memberIds, payload.member.id] }
            : s
        )
      );
    });

    socket.on('user:updated', (payload: { user: UserProfile }) => {
      const updated = payload.user;
      setUser((cur) => (cur?.id === updated.id ? updated : cur));
      setServers((prev) =>
        prev.map((s) => ({
          ...s,
          members: s.members.map((m) => (m.id === updated.id ? updated : m)),
        }))
      );
      setDmConversations((prev) =>
        prev.map((dm) => (dm.peer.id === updated.id ? { ...dm, peer: updated } : dm))
      );
    });

    const showCallNotice = (msg: string) => {
      setCallNotice(msg);
      if (callNoticeTimerRef.current) {
        window.clearTimeout(callNoticeTimerRef.current);
      }
      callNoticeTimerRef.current = window.setTimeout(() => {
        setCallNotice('');
      }, 3600);
    };

    const findVoiceChannelById = (channelId: string): Channel | null => {
      for (const s of serversRef.current) {
        const ch = s.channels.find((c) => c.id === channelId && c.type === 'voice');
        if (ch) return ch;
      }
      return null;
    };

    socket.on('call:incoming', (call: CallInvite) => {
      setIncomingCall(call);
      const desktopBridge = (
        window as unknown as {
          desktopApp?: { notifyIncomingCall?: (p: { title: string; body: string }) => void };
        }
      ).desktopApp;

      if (desktopBridge?.notifyIncomingCall) {
        desktopBridge.notifyIncomingCall({
          title: `${call.callerDisplayName} seni arıyor`,
          body: `${call.channelName} sesli odasına davet ediyor. Kabul et veya reddet.`,
        });
      } else if (
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted' &&
        document.visibilityState !== 'visible'
      ) {
        try {
          const n = new Notification(`${call.callerDisplayName} seni arıyor`, {
            body: `${call.channelName} sesli odasına davet ediyor.`,
            icon: '/pwa-192x192.png',
          });
          n.onclick = () => {
            window.focus();
            n.close();
          };
        } catch {
          // Ignore browser notification restrictions
        }
      }
    });

    socket.on('call:ringing', (call: CallInvite) => {
      setOutgoingCall(call);
    });

    socket.on(
      'call:ended',
      (payload: CallInvite & { reason: 'accepted' | 'rejected' | 'cancelled' | 'timeout' }) => {
        setIncomingCall((cur) => (cur?.callId === payload.callId ? null : cur));
        setOutgoingCall((cur) => (cur?.callId === payload.callId ? null : cur));

        const myId = userRef.current?.id;
        if (payload.reason === 'accepted' && myId === payload.callerUserId) {
          if (activeVoiceChannelIdRef.current !== payload.channelId) {
            const target = findVoiceChannelById(payload.channelId);
            if (target && joinVoiceChannelRef.current) {
              if (target.serverId) {
                setViewMode('server');
                setSelectedServerId(target.serverId);
              }
              void joinVoiceChannelRef.current(target);
            }
          }
          showCallNotice(`${payload.calleeDisplayName} aramayı kabul etti.`);
        } else if (payload.reason === 'rejected' && myId === payload.callerUserId) {
          showCallNotice(`${payload.calleeDisplayName} aramayı reddetti.`);
        } else if (payload.reason === 'timeout') {
          showCallNotice(
            myId === payload.callerUserId
              ? `${payload.calleeDisplayName} aramaya yanıt vermedi.`
              : `${payload.callerDisplayName} tarafından gelen arama cevapsız kaldı.`
          );
        } else if (payload.reason === 'cancelled' && myId === payload.calleeUserId) {
          showCallNotice(`${payload.callerDisplayName} aramayı iptal etti.`);
        }
      }
    );

    socket.on('call:error', (payload: { message?: string }) => {
      if (payload?.message) showCallNotice(payload.message);
    });

    return () => {
      document.removeEventListener('visibilitychange', handleResumeFromBackground);
      window.removeEventListener('pageshow', handleResumeFromBackground);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('pointerdown', handleUserGestureUnlock);
      window.removeEventListener('keydown', handleUserGestureUnlock);
      if (callNoticeTimerRef.current) {
        window.clearTimeout(callNoticeTimerRef.current);
      }
      for (const t of messageToastTimersRef.current.values()) {
        window.clearTimeout(t);
      }
      messageToastTimersRef.current.clear();
      releaseWakeLock();
      stopBackgroundAudioKeepAlive();
      cleanupVoicePeers();
      socket.disconnect();
      socketRef.current = null;
      setMySocketId('');
    };
  }, [
    token,
    loadWorkspace,
    fetchIceServers,
    createPeerConnection,
    cleanupSinglePeer,
    cleanupVoicePeers,
    ensureLocalScreenTracksNegotiated,
    flushPendingIceCandidates,
    replaceLocalAudioTrackOnPeers,
    buildProcessedMicStream,
    syncAudioElementRouting,
    acquireWakeLock,
    releaseWakeLock,
    stopBackgroundAudioKeepAlive,
  ]);

  // Fetch messages when active text/DM channel changes
  useEffect(() => {
    if (!token || !selectedChannelId) return;
    socketRef.current?.emit('channel:join', selectedChannelId);
    setLoadingMessages(true);
    apiFetch<{ messages: Message[] }>(`/api/channels/${selectedChannelId}/messages`, { token })
      .then((res) => {
        setMessagesByChannel((prev) => ({ ...prev, [selectedChannelId]: res.messages }));
      })
      .catch(() => undefined)
      .finally(() => setLoadingMessages(false));

    return () => {
      if (selectedChannelId !== activeVoiceChannelIdRef.current) {
        socketRef.current?.emit('channel:leave', selectedChannelId);
      }
    };
  }, [token, selectedChannelId]);

  // Join and load messages for the active voice channel so inline voice chat works in real time
  useEffect(() => {
    if (!token || !activeVoiceChannelId) return;
    socketRef.current?.emit('channel:join', activeVoiceChannelId);
    apiFetch<{ messages: Message[] }>(`/api/channels/${activeVoiceChannelId}/messages`, { token })
      .then((res) => {
        setMessagesByChannel((prev) => ({ ...prev, [activeVoiceChannelId]: res.messages }));
      })
      .catch(() => undefined);

    return () => {
      socketRef.current?.emit('channel:leave', activeVoiceChannelId);
    };
  }, [token, activeVoiceChannelId]);

  const currentServer = servers.find((s) => s.id === selectedServerId) ?? null;
  const activeDm =
    viewMode === 'dm'
      ? dmConversations.find((c) => c.channelId === selectedChannelId) ?? null
      : null;

  const activeTextChannel: Channel | null =
    viewMode === 'dm' && activeDm
      ? {
          id: activeDm.channelId,
          serverId: null,
          name: activeDm.peer.displayName,
          topic: `@${activeDm.peer.username}`,
          type: 'dm',
          createdAt: activeDm.updatedAt,
        }
      : currentServer?.channels.find((c) => c.id === selectedChannelId && c.type === 'text') ??
        currentServer?.channels.find((c) => c.type === 'text') ??
        null;

  // Keep selectedChannelId synchronized when switching servers or deleting channels
  useEffect(() => {
    if (viewMode === 'server' && currentServer && !selectedChannelId) {
      const firstText = currentServer.channels.find((c) => c.type === 'text');
      if (firstText) setSelectedChannelId(firstText.id);
    }
  }, [viewMode, currentServer, selectedChannelId]);

  // Find active voice channel info across servers
  let activeVoiceChannel: Channel | null = null;
  if (activeVoiceChannelId) {
    for (const s of servers) {
      const found = s.channels.find((c) => c.id === activeVoiceChannelId);
      if (found) {
        activeVoiceChannel = found;
        break;
      }
    }
  }

  // Keep mobile browsers recognizing active voice lobby as an ongoing audio session
  useEffect(() => {
    const nav = navigator as Navigator & {
      mediaSession?: MediaSession;
    };
    if (!activeVoiceChannel) {
      if (nav.mediaSession) {
        nav.mediaSession.metadata = null;
        nav.mediaSession.playbackState = 'none';
      }
      releaseWakeLock();
      return;
    }

    void acquireWakeLock();
    if (nav.mediaSession && typeof MediaMetadata !== 'undefined') {
      try {
        nav.mediaSession.metadata = new MediaMetadata({
          title: activeVoiceChannel.name,
          artist: 'Duman',
          album: 'Sesli Lobi',
        });
        nav.mediaSession.playbackState = 'playing';
        nav.mediaSession.setActionHandler('play', () => {
          for (const audio of remoteAudiosRef.current.values()) {
            void audio.play().catch(() => undefined);
          }
        });
        nav.mediaSession.setActionHandler('pause', () => {
          // Keep audio alive during voice call
          if (nav.mediaSession) nav.mediaSession.playbackState = 'playing';
        });
      } catch {
        // Safe fallback if browser restricts MediaSession handlers
      }
    }
  }, [activeVoiceChannel, acquireWakeLock, releaseWakeLock]);

  useEffect(() => {
    serversRef.current = servers;
  }, [servers]);

  useEffect(() => {
    dmConversationsRef.current = dmConversations;
  }, [dmConversations]);

  useEffect(() => {
    selectedChannelIdRef.current = selectedChannelId;
    if (selectedChannelId && !showVoiceStage) {
      setUnreadByChannel((prev) => {
        if (!prev[selectedChannelId]) return prev;
        const next = { ...prev };
        delete next[selectedChannelId];
        return next;
      });
    }
  }, [selectedChannelId, showVoiceStage]);

  useEffect(() => {
    showVoiceStageRef.current = showVoiceStage;
    if (showVoiceStage && activeVoiceChannelIdRef.current) {
      const vid = activeVoiceChannelIdRef.current;
      setUnreadByChannel((prev) => {
        if (!prev[vid]) return prev;
        const next = { ...prev };
        delete next[vid];
        return next;
      });
    }
  }, [showVoiceStage]);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const dismissMessageToast = useCallback((id: string) => {
    const t = messageToastTimersRef.current.get(id);
    if (t) {
      window.clearTimeout(t);
      messageToastTimersRef.current.delete(id);
    }
    setMessageToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const focusChannelById = useCallback(
    (channelId: string, isDm?: boolean, toastId?: string) => {
      if (toastId) dismissMessageToast(toastId);
      if (isDm || dmConversationsRef.current.some((c) => c.channelId === channelId)) {
        setViewMode('dm');
        setSelectedChannelId(channelId);
        setShowVoiceStage(false);
        setMobileNavOpen(false);
        return;
      }
      for (const srv of serversRef.current) {
        const ch = srv.channels.find((c) => c.id === channelId);
        if (ch) {
          setViewMode('server');
          setSelectedServerId(srv.id);
          if (ch.type === 'voice') {
            if (activeVoiceChannelIdRef.current === ch.id) {
              setShowVoiceStage(true);
            } else {
              setSelectedChannelId(ch.id);
              setShowVoiceStage(false);
            }
          } else {
            setSelectedChannelId(ch.id);
            setShowVoiceStage(false);
          }
          setMobileNavOpen(false);
          return;
        }
      }
    },
    [dismissMessageToast]
  );

  useEffect(() => {
    const desktopBridge = (
      window as unknown as {
        desktopApp?: {
          onMessageFocus?: (cb: (payload: { channelId: string; isDm?: boolean }) => void) => () => void;
        };
      }
    ).desktopApp;
    if (!desktopBridge?.onMessageFocus) return;
    return desktopBridge.onMessageFocus((payload) => {
      if (payload?.channelId) {
        focusChannelById(payload.channelId, payload.isDm);
      }
    });
  }, [focusChannelById]);

  useEffect(() => {
    function handleGlobalEscape(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      if (modal) {
        e.preventDefault();
        setModal(null);
        return;
      }
      if (mobileNavOpen) {
        e.preventDefault();
        setMobileNavOpen(false);
        return;
      }
      if (mobileMembersOpen) {
        e.preventDefault();
        setMobileMembersOpen(false);
      }
    }
    window.addEventListener('keydown', handleGlobalEscape);
    return () => window.removeEventListener('keydown', handleGlobalEscape);
  }, [modal, mobileNavOpen, mobileMembersOpen]);

  async function joinVoiceChannel(channel: Channel) {
    if (!token) return;
    setMicError('');
    if (activeVoiceChannelId === channel.id) {
      setShowVoiceStage(true);
      setMobileNavOpen(false);
      startBackgroundAudioKeepAlive();
      return;
    }

    cleanupVoicePeers();
    startBackgroundAudioKeepAlive();
    await fetchIceServers(token);
    try {
      const selectedInput = audioSettingsRef.current.inputDeviceId;
      activeInputDeviceIdRef.current = selectedInput;
      const rawStream = await navigator.mediaDevices.getUserMedia({
        audio: getMicAudioConstraints(selectedInput),
      });
      rawMicStreamRef.current = rawStream;
      const attachRecovery = (src: MediaStream) => {
        for (const track of src.getAudioTracks()) {
          track.enabled = true;
          track.onended = () => {
            if (activeVoiceChannelIdRef.current === channel.id) {
              void navigator.mediaDevices
                .getUserMedia({
                  audio: getMicAudioConstraints(audioSettingsRef.current.inputDeviceId),
                })
                .then((fresh) => {
                  rawMicStreamRef.current = fresh;
                  attachRecovery(fresh);
                  const processed = buildProcessedMicStream(fresh);
                  for (const t of processed.getAudioTracks()) t.enabled = !mutedRef.current;
                  localStreamRef.current = processed;
                  const newTrack = processed.getAudioTracks()[0];
                  if (newTrack) {
                    replaceLocalAudioTrackOnPeers(newTrack, channel.id);
                  }
                })
                .catch(() => undefined);
            }
          };
        }
      };
      attachRecovery(rawStream);
      const processedStream = buildProcessedMicStream(rawStream);
      for (const track of processedStream.getAudioTracks()) {
        track.enabled = !mutedRef.current;
      }
      localStreamRef.current = processedStream;
    } catch {
      setMicError('Mikrofon erişimi alınamadı; dinleme modunda katıldınız.');
    }

    setActiveVoiceChannelId(channel.id);
    setShowVoiceStage(true);
    setMobileNavOpen(false);
    void acquireWakeLock();
    appendAppLog('voice', `Sesli odaya katılındı: ${channel.name} (${channel.id})`);

    socketRef.current?.emit('voice:join', {
      channelId: channel.id,
      muted: mutedRef.current,
      deafened: deafenedRef.current,
    });
  }

  async function reconnectVoice() {
    const channelId = activeVoiceChannelIdRef.current;
    if (!channelId || !token) return;
    setMicError('');
    startBackgroundAudioKeepAlive();
    await fetchIceServers(token);
    cleanupVoicePeers(true);
    if (!rawMicStreamRef.current || !rawMicStreamRef.current.getAudioTracks().some((t) => t.readyState === 'live')) {
      try {
        const fresh = await navigator.mediaDevices.getUserMedia({
          audio: getMicAudioConstraints(audioSettingsRef.current.inputDeviceId),
        });
        rawMicStreamRef.current = fresh;
        const processed = buildProcessedMicStream(fresh);
        for (const t of processed.getAudioTracks()) t.enabled = !mutedRef.current;
        localStreamRef.current = processed;
      } catch {
        setMicError('Mikrofon erişimi alınamadı; dinleme modunda yeniden bağlanıldı.');
      }
    }
    const screenActive = Boolean(
      localScreenStreamRef.current &&
        localScreenStreamRef.current.getVideoTracks().some((t) => t.readyState === 'live')
    );
    socketRef.current?.emit('voice:join', {
      channelId,
      muted: mutedRef.current,
      deafened: deafenedRef.current,
      screenSharing: screenActive,
      screenStreamId: screenActive ? localScreenStreamRef.current?.id ?? null : null,
    });
  }

  joinVoiceChannelRef.current = joinVoiceChannel;

  function handleCallUser(target: UserProfile) {
    if (!socketRef.current) return;
    if (
      typeof Notification !== 'undefined' &&
      Notification.permission === 'default' &&
      !(window as unknown as { desktopApp?: { isElectron?: boolean } }).desktopApp?.isElectron
    ) {
      void Notification.requestPermission().catch(() => undefined);
    }

    const activeVoiceId = activeVoiceChannelIdRef.current;
    const fallbackVoiceId =
      currentServer?.channels.find((c) => c.type === 'voice')?.id ??
      servers
        .flatMap((s) => s.channels)
        .find((c) => c.type === 'voice' && c.serverId && target.id !== user?.id)?.id;

    socketRef.current.emit('call:invite', {
      calleeUserId: target.id,
      channelId: activeVoiceId ?? fallbackVoiceId ?? undefined,
    });
  }

  function handleAcceptCall(call: CallInvite) {
    setIncomingCall(null);
    socketRef.current?.emit('call:respond', { callId: call.callId, accept: true });

    let targetChannel: Channel | null = null;
    for (const s of serversRef.current) {
      const found = s.channels.find((c) => c.id === call.channelId && c.type === 'voice');
      if (found) {
        targetChannel = found;
        break;
      }
    }
    if (targetChannel) {
      if (targetChannel.serverId) {
        setViewMode('server');
        setSelectedServerId(targetChannel.serverId);
      }
      void joinVoiceChannel(targetChannel);
    }
  }

  function handleRejectCall(call: CallInvite) {
    setIncomingCall(null);
    socketRef.current?.emit('call:respond', { callId: call.callId, accept: false });
  }

  function handleCancelCall(call: CallInvite) {
    setOutgoingCall(null);
    socketRef.current?.emit('call:cancel', { callId: call.callId });
  }

  function leaveVoiceChannel() {
    if (activeVoiceChannelIdRef.current) {
      appendAppLog('voice', `Sesli odadan ayrılındı: ${activeVoiceChannelIdRef.current}`);
    }
    releaseWakeLock();
    stopBackgroundAudioKeepAlive();
    cleanupVoicePeers();
    socketRef.current?.emit('voice:leave');
    setActiveVoiceChannelId(null);
    setShowVoiceStage(false);
    setMicError('');
  }

  const handlePrepareUpdate = useCallback(async (): Promise<PendingVoiceResume | null> => {
    const activeId = activeVoiceChannelIdRef.current;
    let pendingVoice: PendingVoiceResume | null = null;
    if (activeId) {
      let srvId: string | null = selectedServerId;
      for (const s of serversRef.current) {
        if (s.channels.some((c) => c.id === activeId)) {
          srvId = s.id;
          break;
        }
      }
      pendingVoice = {
        channelId: activeId,
        serverId: srvId,
        muted: mutedRef.current,
        deafened: deafenedRef.current,
        savedAt: Date.now(),
      };
    }

    await savePersistedSettingsAsync({
      themeId,
      audioSettings: audioSettingsRef.current,
      showMembers,
      lastServerId: selectedServerId,
      lastChannelId: selectedChannelId,
      lastViewMode: viewMode === 'games' ? 'server' : viewMode,
      pendingVoice,
    });
    appendAppLog(
      'update',
      `Güncelleme öncesi ayarlar kaydedildi${pendingVoice ? ` (sesli lobi: ${pendingVoice.channelId})` : ''}.`
    );
    return pendingVoice;
  }, [themeId, showMembers, selectedServerId, selectedChannelId, viewMode]);

  // Automatically rejoin the previous voice lobby after an update restart
  useEffect(() => {
    if (!settingsLoaded || !token || !user || servers.length === 0 || !mySocketId) return;
    const pending = pendingVoiceRef.current;
    if (!pending) return;

    pendingVoiceRef.current = null;
    savePersistedSettings({ pendingVoice: null });

    if (Date.now() - pending.savedAt > 15 * 60 * 1000) return;

    let targetChannel: Channel | null = null;
    for (const srv of servers) {
      const ch = srv.channels.find((c) => c.id === pending.channelId && c.type === 'voice');
      if (ch) {
        targetChannel = ch;
        break;
      }
    }
    if (!targetChannel) {
      appendAppLog('voice', `Güncelleme sonrası önceki sesli lobi bulunamadı: ${pending.channelId}`, 'WARN');
      return;
    }

    mutedRef.current = pending.muted;
    deafenedRef.current = pending.deafened;
    setMuted(pending.muted);
    setDeafened(pending.deafened);
    setViewMode('server');
    setSelectedServerId(targetChannel.serverId);

    void joinVoiceChannelRef.current?.(targetChannel);
    appendAppLog('voice', `Güncelleme sonrası sesli lobiye yeniden bağlanıldı: ${targetChannel.name}`);
    setCallNotice('Önceki sesli lobiye yeniden bağlanıldı.');
    if (callNoticeTimerRef.current) window.clearTimeout(callNoticeTimerRef.current);
    callNoticeTimerRef.current = window.setTimeout(() => setCallNotice(''), 4200);
  }, [settingsLoaded, token, user, servers, mySocketId]);

  const toggleMute = useCallback(() => {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getAudioTracks()) {
        track.enabled = !next;
      }
    }
    if (rawMicStreamRef.current) {
      for (const track of rawMicStreamRef.current.getAudioTracks()) {
        track.enabled = !next;
      }
    }
    if (activeVoiceChannelIdRef.current) {
      socketRef.current?.emit('voice:state', {
        channelId: activeVoiceChannelIdRef.current,
        muted: next,
        deafened: deafenedRef.current,
      });
    }
  }, []);

  // Live speaking detection (local mic + all remote peers) and voice-priority auto-ducking
  useEffect(() => {
    if (!activeVoiceChannelId) {
      speakingLastAtRef.current.clear();
      setSpeakingSocketIds((prev) => (prev.length === 0 ? prev : []));
      return;
    }

    const computeRms = (analyser: AnalyserNode, data: Uint8Array<ArrayBuffer>): number => {
      analyser.getByteTimeDomainData(data);
      let sumSq = 0;
      for (let i = 0; i < data.length; i += 1) {
        const normalized = (data[i] - 128) / 128;
        sumSq += normalized * normalized;
      }
      return Math.sqrt(sumSq / data.length);
    };

    const interval = window.setInterval(() => {
      const ctx = audioCtxRef.current;
      const nowMs = Date.now();
      const speakingMap = speakingLastAtRef.current;
      let anyRemoteSpeaking = false;

      if (ctx && ctx.state === 'running') {
        // 1. Local mic speaking detection (connects only to AnalyserNode, never destination -> zero echo)
        const rawMic = rawMicStreamRef.current;
        const hasLiveMic = Boolean(rawMic && rawMic.getAudioTracks().some((t) => t.readyState === 'live'));
        if (hasLiveMic && rawMic) {
          if (!localMicAnalyserRef.current || localMicAnalyserRef.current.streamId !== rawMic.id) {
            try {
              localMicAnalyserRef.current?.source.disconnect();
              localMicAnalyserRef.current?.analyser.disconnect();
            } catch {
              // Ignore
            }
            try {
              const source = ctx.createMediaStreamSource(rawMic);
              const analyser = ctx.createAnalyser();
              analyser.fftSize = 256;
              source.connect(analyser);
              localMicAnalyserRef.current = {
                source,
                analyser,
                data: new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount)),
                streamId: rawMic.id,
              };
            } catch {
              localMicAnalyserRef.current = null;
            }
          }

          const mySid = mySocketIdRef.current;
          if (localMicAnalyserRef.current && mySid && !mutedRef.current && !deafenedRef.current) {
            const rms = computeRms(localMicAnalyserRef.current.analyser, localMicAnalyserRef.current.data);
            if (rms > 0.02) {
              speakingMap.set(mySid, nowMs);
            }
          }
        } else if (localMicAnalyserRef.current) {
          try {
            localMicAnalyserRef.current.source.disconnect();
            localMicAnalyserRef.current.analyser.disconnect();
          } catch {
            // Ignore
          }
          localMicAnalyserRef.current = null;
        }

        // 2. Remote participants speaking detection
        if (!deafenedRef.current) {
          for (const [sid, node] of remoteVoiceNodesRef.current.entries()) {
            const rms = computeRms(node.analyser, node.data);
            if (rms > 0.018) {
              speakingMap.set(sid, nowMs);
              anyRemoteSpeaking = true;
            }
          }
        }
      }

      // Hold speaking highlight for 350ms so glow doesn't flicker between words
      const activeIds: string[] = [];
      for (const [sid, lastAt] of Array.from(speakingMap.entries())) {
        if (nowMs - lastAt < 350) {
          activeIds.push(sid);
        } else {
          speakingMap.delete(sid);
        }
      }
      activeIds.sort();
      setSpeakingSocketIds((prev) => {
        if (prev.length === activeIds.length && prev.every((id, idx) => id === activeIds[idx])) {
          return prev;
        }
        return activeIds;
      });

      // 3. Voice-priority auto-ducking for remote screen-share audio
      if (!ctx || ctx.state === 'closed' || remoteScreenAudioNodesRef.current.size === 0) {
        return;
      }
      const settings = audioSettingsRef.current;
      if (deafenedRef.current) {
        for (const node of remoteScreenAudioNodesRef.current.values()) {
          node.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.04);
        }
        return;
      }
      if (settings.duckScreenAudio && anyRemoteSpeaking) {
        lastSpeakingAtRef.current = nowMs;
      }
      const shouldDuck = settings.duckScreenAudio && nowMs - lastSpeakingAtRef.current < 700;
      const targetGain = shouldDuck
        ? settings.screenShareVolume * 0.25
        : settings.screenShareVolume;

      for (const node of remoteScreenAudioNodesRef.current.values()) {
        node.gain.gain.setTargetAtTime(targetGain, ctx.currentTime, shouldDuck ? 0.08 : 0.25);
      }
    }, 100);

    return () => {
      window.clearInterval(interval);
      speakingLastAtRef.current.clear();
    };
  }, [activeVoiceChannelId]);

  // Period (.) hotkey to toggle microphone mute while in a voice channel (ignored in text inputs)
  useEffect(() => {
    if (!activeVoiceChannelId) return;
    function handleMuteHotkey(e: KeyboardEvent) {
      if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key !== '.' && e.code !== 'Period' && e.code !== 'NumpadDecimal') return;
      const active = document.activeElement as HTMLElement | null;
      if (active) {
        const tag = active.tagName.toLowerCase();
        if (tag === 'input' || tag === 'textarea' || tag === 'select' || active.isContentEditable) {
          return;
        }
      }
      e.preventDefault();
      toggleMute();
    }
    window.addEventListener('keydown', handleMuteHotkey);
    return () => window.removeEventListener('keydown', handleMuteHotkey);
  }, [activeVoiceChannelId, toggleMute]);

  function toggleDeafen() {
    const next = !deafenedRef.current;
    deafenedRef.current = next;
    setDeafened(next);
    const nextMuted = next ? true : mutedRef.current;
    if (next && !mutedRef.current) {
      mutedRef.current = true;
      setMuted(true);
      if (localStreamRef.current) {
        for (const track of localStreamRef.current.getAudioTracks()) {
          track.enabled = false;
        }
      }
      if (rawMicStreamRef.current) {
        for (const track of rawMicStreamRef.current.getAudioTracks()) {
          track.enabled = false;
        }
      }
    }
    if (activeVoiceChannelIdRef.current) {
      socketRef.current?.emit('voice:state', {
        channelId: activeVoiceChannelIdRef.current,
        muted: nextMuted,
        deafened: next,
      });
    }
  }

  function renegotiateAllPeers(channelId: string) {
    for (const [targetSocketId, pc] of peerConnectionsRef.current.entries()) {
      void sendOfferToPeer(channelId, targetSocketId, pc, false);
    }
  }

  function stopScreenShare() {
    const stream = localScreenStreamRef.current;
    if (stream) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
      localScreenStreamRef.current = null;
    }
    setLocalScreenStream(null);

    for (const [targetSocketId, senders] of screenSendersRef.current.entries()) {
      const pc = peerConnectionsRef.current.get(targetSocketId);
      if (pc) {
        for (const sender of senders) {
          try {
            pc.removeTrack(sender);
          } catch {
            // Track may already be detached
          }
        }
      }
    }
    screenSendersRef.current.clear();

    const channelId = activeVoiceChannelIdRef.current;
    if (channelId) {
      renegotiateAllPeers(channelId);
      socketRef.current?.emit('voice:state', {
        channelId,
        screenSharing: false,
        screenStreamId: null,
      });
    }
  }

  function toggleScreenShare() {
    setMicError('');
    if (localScreenStreamRef.current) {
      stopScreenShare();
      return;
    }
    if (!activeVoiceChannelIdRef.current) return;
    setModal({ type: 'share-screen' });
  }

  async function startScreenShare(options: { includeAudio: boolean; source: ShareSourceMode }) {
    const { includeAudio, source } = options;
    setModal(null);
    setMicError('');
    const channelId = activeVoiceChannelIdRef.current;
    if (!channelId) return;

    let screenStream: MediaStream;
    if (source === 'screen') {
      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
        setMicError(
          'Bu mobil tarayıcı ekran paylaşımını desteklemiyor. Paylaşım menüsünden Arka veya Ön Kamera seçeneğini kullanabilirsin.'
        );
        return;
      }

      try {
        screenStream = await navigator.mediaDevices.getDisplayMedia({
          video: {
            width: { ideal: 1280, max: 1920 },
            height: { ideal: 720, max: 1080 },
            frameRate: { ideal: 24, max: 30 },
          },
          audio: includeAudio
            ? {
                echoCancellation: false,
                noiseSuppression: false,
                autoGainControl: false,
                channelCount: 1,
              }
            : false,
        });
      } catch (err) {
        const firstErrName = err instanceof Error ? err.name : '';
        if (includeAudio && firstErrName !== 'NotAllowedError' && firstErrName !== 'AbortError') {
          try {
            screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
          } catch (fallbackErr) {
            const name = (fallbackErr instanceof Error ? fallbackErr.name : '') || firstErrName;
            if (name === 'NotSupportedError' || name === 'TypeError') {
              setMicError(
                'Bu cihazda doğrudan ekran yakalama kısıtlı. Paylaşım menüsünden Arka Kamera veya Ön Kamera ile canlı görüntü aktarabilirsin.'
              );
            } else {
              setMicError('Ekran paylaşımı iptal edildi veya tarayıcı izni verilmedi.');
            }
            return;
          }
        } else {
          if (firstErrName === 'NotSupportedError' || firstErrName === 'TypeError') {
            setMicError(
              'Bu cihazda doğrudan ekran yakalama kısıtlı. Paylaşım menüsünden Arka Kamera veya Ön Kamera ile canlı görüntü aktarabilirsin.'
            );
          } else {
            setMicError('Ekran paylaşımı iptal edildi veya tarayıcı izni verilmedi.');
          }
          return;
        }
      }
    } else {
      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
        setMicError('Bu cihazda kamera paylaşımı desteklenmiyor.');
        return;
      }
      const facingMode = source === 'camera-rear' ? 'environment' : 'user';
      try {
        screenStream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
            frameRate: { ideal: 30, max: 30 },
          },
          audio: includeAudio
            ? { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
            : false,
        });
      } catch {
        try {
          screenStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        } catch {
          setMicError('Kamera açılamadı. Kamera iznini kontrol edin.');
          return;
        }
      }
    }

    localScreenStreamRef.current = screenStream;
    setLocalScreenStream(screenStream);
    setShowVoiceStage(true);

    const videoTrack = screenStream.getVideoTracks()[0];
    if (videoTrack) {
      if ('contentHint' in videoTrack) {
        // Motion hint prevents frame-freezing / flicker when sharing video or game audio.
        videoTrack.contentHint = includeAudio ? 'motion' : 'detail';
      }
      videoTrack.onended = () => {
        stopScreenShare();
      };
    }

    for (const [targetSocketId, pc] of peerConnectionsRef.current.entries()) {
      const senders: RTCRtpSender[] = [];
      for (const track of screenStream.getTracks()) {
        const sender = pc.addTrack(track, screenStream);
        tuneScreenVideoSender(sender);
        senders.push(sender);
      }
      screenSendersRef.current.set(targetSocketId, senders);
    }

    renegotiateAllPeers(channelId);
    socketRef.current?.emit('voice:state', {
      channelId,
      screenSharing: true,
      screenStreamId: screenStream.id,
    });
  }

  async function handleCreateServer(name: string) {
    if (!token) return;
    const res = await apiFetch<{ server: ServerSummary }>('/api/servers', {
      method: 'POST',
      token,
      body: JSON.stringify({ name }),
    });
    setServers((prev) => [...prev, res.server]);
    setViewMode('server');
    setSelectedServerId(res.server.id);
    setShowVoiceStage(false);
    const firstText = res.server.channels.find((c) => c.type === 'text');
    setSelectedChannelId(firstText?.id ?? null);
  }

  async function handleJoinServer(inviteCode: string) {
    if (!token) return;
    const res = await apiFetch<{ server: ServerSummary; alreadyMember: boolean }>('/api/servers/join', {
      method: 'POST',
      token,
      body: JSON.stringify({ inviteCode }),
    });
    setServers((prev) =>
      prev.some((s) => s.id === res.server.id)
        ? prev.map((s) => (s.id === res.server.id ? res.server : s))
        : [...prev, res.server]
    );
    setViewMode('server');
    setSelectedServerId(res.server.id);
    setShowVoiceStage(false);
    const firstText = res.server.channels.find((c) => c.type === 'text');
    setSelectedChannelId(firstText?.id ?? null);
  }

  async function handleCreateChannel(data: { name: string; type: 'text' | 'voice'; topic: string }) {
    if (!token || !currentServer) return;
    const res = await apiFetch<{ channel: Channel }>(`/api/servers/${currentServer.id}/channels`, {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    });
    setServers((prev) =>
      prev.map((s) =>
        s.id === currentServer.id && !s.channels.some((c) => c.id === res.channel.id)
          ? { ...s, channels: [...s.channels, res.channel] }
          : s
      )
    );
    if (res.channel.type === 'text') {
      setSelectedChannelId(res.channel.id);
      setShowVoiceStage(false);
    }
  }

  async function handleUpdateChannel(channelId: string, patch: { name: string; topic: string }) {
    if (!token) return;
    const res = await apiFetch<{ channel: Channel }>(`/api/channels/${channelId}`, {
      method: 'PATCH',
      token,
      body: JSON.stringify(patch),
    });
    setServers((prev) =>
      prev.map((s) =>
        s.id === res.channel.serverId
          ? { ...s, channels: s.channels.map((c) => (c.id === res.channel.id ? res.channel : c)) }
          : s
      )
    );
  }

  async function handleDeleteChannel(channelId: string) {
    if (!token) return;
    await apiFetch(`/api/channels/${channelId}`, { method: 'DELETE', token });
  }

  // Automatically join a server when arriving via ?invite=CODE direct link
  useEffect(() => {
    if (!token || !user) return;
    let pending = '';
    try {
      pending = localStorage.getItem('duman_pending_invite')?.trim().toUpperCase() ?? '';
    } catch {
      return;
    }
    if (!pending) return;
    try {
      localStorage.removeItem('duman_pending_invite');
    } catch {
      // Ignore
    }
    void apiFetch<{ server: ServerSummary; alreadyMember: boolean }>('/api/servers/join', {
      method: 'POST',
      token,
      body: JSON.stringify({ inviteCode: pending }),
    })
      .then((res) => {
        setServers((prev) =>
          prev.some((s) => s.id === res.server.id)
            ? prev.map((s) => (s.id === res.server.id ? res.server : s))
            : [...prev, res.server]
        );
        setViewMode('server');
        setSelectedServerId(res.server.id);
        setShowVoiceStage(false);
        const firstText = res.server.channels.find((c) => c.type === 'text');
        setSelectedChannelId(firstText?.id ?? null);
        setCallNotice(
          res.alreadyMember
            ? `${res.server.name} sunucusuna zaten üyesiniz.`
            : `${res.server.name} sunucusuna katıldınız!`
        );
        if (callNoticeTimerRef.current) window.clearTimeout(callNoticeTimerRef.current);
        callNoticeTimerRef.current = window.setTimeout(() => setCallNotice(''), 4000);
      })
      .catch((err: unknown) => {
        setCallNotice(err instanceof Error ? err.message : 'Davet bağlantısı geçersiz.');
        if (callNoticeTimerRef.current) window.clearTimeout(callNoticeTimerRef.current);
        callNoticeTimerRef.current = window.setTimeout(() => setCallNotice(''), 4000);
      });
  }, [token, user]);

  async function handleRegenerateInvite() {
    if (!token || !currentServer) return;
    const res = await apiFetch<{ inviteCode: string }>(`/api/servers/${currentServer.id}/invite`, {
      method: 'POST',
      token,
    });
    setServers((prev) =>
      prev.map((s) => (s.id === currentServer.id ? { ...s, inviteCode: res.inviteCode } : s))
    );
  }

  async function handleOpenDm(peer: UserProfile) {
    if (!token || !user || peer.id === user.id) return;
    const res = await apiFetch<{ conversation: DmConversation }>('/api/dm/open', {
      method: 'POST',
      token,
      body: JSON.stringify({ peerId: peer.id }),
    });
    setDmConversations((prev) => {
      if (prev.some((c) => c.channelId === res.conversation.channelId)) return prev;
      return [res.conversation, ...prev];
    });
    setViewMode('dm');
    setSelectedChannelId(res.conversation.channelId);
    setShowVoiceStage(false);
    setMobileNavOpen(false);
  }

  async function handleSaveProfile(patch: { displayName: string; statusText: string; bio: string; color: string }) {
    if (!token) return;
    const res = await apiFetch<{ user: UserProfile }>('/api/auth/profile', {
      method: 'PATCH',
      token,
      body: JSON.stringify(patch),
    });
    setUser(res.user);
  }

  function handleLogout() {
    void apiFetch('/api/auth/logout', { method: 'POST', token }).catch(() => undefined);
    leaveVoiceChannel();
    socketRef.current?.disconnect();
    setToken(null);
    setUser(null);
    setServers([]);
    setDmConversations([]);
    setMessagesByChannel({});
    setSelectedServerId(null);
    setSelectedChannelId(null);
  }

  if (checkingSession) {
    return (
      <div className="min-h-dvh h-dvh w-full bg-[#343B4A] text-[#B0BACB] flex flex-col items-center justify-center gap-3">
        <img
          src="/duman-logo.png"
          alt="Duman"
          className="w-11 h-11 rounded-xl shadow-[0_0_20px_rgba(52,211,153,0.28)] animate-pulse"
        />
        <span className="text-xs">Duman başlatılıyor...</span>
      </div>
    );
  }

  if (!token || !user) {
    return (
      <AuthScreen
        desktopExeAvailable={Boolean(health?.desktopExeAvailable)}
        activeTheme={themeId}
        onChangeTheme={handleChangeTheme}
        onAuthenticated={(newToken, loggedInUser) => {
          setToken(newToken);
          setUser(loggedInUser);
        }}
      />
    );
  }

  const isServerOwner = Boolean(
    currentServer && (currentServer.ownerId === user.id || currentServer.ownerId === 'system')
  );
  const canManageChannels = isServerOwner;

  const textChannels = currentServer?.channels.filter((c) => c.type === 'text') ?? [];
  const voiceChannels = currentServer?.channels.filter((c) => c.type === 'voice') ?? [];

  const onlineMembers = currentServer?.members.filter((m) => onlineUserIds.includes(m.id)) ?? [];
  const offlineMembers = currentServer?.members.filter((m) => !onlineUserIds.includes(m.id)) ?? [];

  const activeMessages = activeTextChannel ? messagesByChannel[activeTextChannel.id] ?? [] : [];
  const activeTypingNames = activeTextChannel
    ? Object.entries(typingByChannel[activeTextChannel.id] ?? {})
        .filter(([uid]) => uid !== user.id)
        .map(([, name]) => name)
    : [];

  const voiceMessages = activeVoiceChannel ? messagesByChannel[activeVoiceChannel.id] ?? [] : [];
  const voiceTypingNames = activeVoiceChannel
    ? Object.entries(typingByChannel[activeVoiceChannel.id] ?? {})
        .filter(([uid]) => uid !== user.id)
        .map(([, name]) => name)
    : [];

  const sidebarContent = (
    <div className="flex h-full">
      {/* Server Rail */}
      <nav
        aria-label="Sunucular"
        className="w-11 sm:w-12 md:w-14 lg:w-16 shrink-0 h-full bg-[#272C38] border-r border-[#444D61] flex flex-col items-center pt-[max(0.6rem,env(safe-area-inset-top))] pb-[max(0.6rem,env(safe-area-inset-bottom))] gap-1.5 lg:gap-2 overflow-y-auto chat-scroll"
      >
        <button
          type="button"
          onClick={() => {
            setViewMode('dm');
            setShowVoiceStage(false);
            if (dmConversations.length > 0) {
              setSelectedChannelId(dmConversations[0].channelId);
            } else {
              setSelectedChannelId(null);
            }
          }}
          title="Duman — Özel Mesajlar"
          className={`w-8 h-8 md:w-9 md:h-9 lg:w-10 lg:h-10 rounded-xl lg:rounded-2xl flex items-center justify-center transition-all shrink-0 overflow-hidden ${
            viewMode === 'dm'
              ? 'ring-2 ring-emerald-400/80 shadow-[0_0_16px_rgba(52,211,153,0.35)] rounded-xl'
              : 'hover:ring-2 hover:ring-[#5B73E8]/70'
          }`}
        >
          <img src="/duman-logo.png" alt="Duman" className="w-full h-full object-cover" />
        </button>

        <div className="w-6 h-px bg-[#444D61] my-0.5 shrink-0" />

        {servers.map((srv) => {
          const active = viewMode === 'server' && selectedServerId === srv.id;
          return (
            <button
              key={srv.id}
              type="button"
              onClick={() => {
                setViewMode('server');
                setSelectedServerId(srv.id);
                setShowVoiceStage(false);
                const firstText = srv.channels.find((c) => c.type === 'text');
                setSelectedChannelId(firstText?.id ?? null);
              }}
              title={srv.name}
              className={`w-8 h-8 md:w-9 md:h-9 lg:w-10 lg:h-10 rounded-xl lg:rounded-2xl flex items-center justify-center text-[11px] lg:text-xs font-bold text-white transition-all shrink-0 ${
                active ? 'ring-2 ring-white ring-offset-2 ring-offset-[#272C38] rounded-xl' : 'opacity-88 hover:opacity-100'
              }`}
              style={{ backgroundColor: srv.color }}
            >
              {srv.iconText}
            </button>
          );
        })}

        <div className="w-6 h-px bg-[#444D61] my-0.5 shrink-0" />

        <button
          type="button"
          onClick={() => {
            setViewMode('games');
            setShowVoiceStage(false);
            socketRef.current?.emit('games:lobbies:sync');
            void refreshLeaderboard();
          }}
          title="Oyun Merkezi — Pişti, 101 Okey & Skorlar"
          aria-label="Oyun Merkezi"
          className={`relative w-8 h-8 md:w-9 md:h-9 lg:w-10 lg:h-10 rounded-xl lg:rounded-2xl flex items-center justify-center transition-all shrink-0 ${
            viewMode === 'games'
              ? 'bg-[#5B73E8] text-white keep-white ring-2 ring-white ring-offset-2 ring-offset-[#272C38] rounded-xl'
              : 'bg-[#343B4A] hover:bg-[#464F64] text-[#A8B8FF] hover:text-white'
          }`}
        >
          <Gamepad2 className="w-4 h-4 lg:w-5 lg:h-5" />
          {gameLobbies.filter((l) => l.status === 'waiting').length > 0 && viewMode !== 'games' && (
            <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-[#272C38]" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setModal({ type: 'server' })}
          title="Sunucu oluştur veya katıl"
          aria-label="Sunucu oluştur veya katıl"
          className="w-8 h-8 md:w-9 md:h-9 lg:w-10 lg:h-10 rounded-xl lg:rounded-2xl bg-[#343B4A] hover:bg-[#464F64] text-[#B0BACB] hover:text-emerald-300 flex items-center justify-center transition-colors shrink-0 mt-0.5"
        >
          <Plus className="w-4 h-4 lg:w-5 lg:h-5" />
        </button>
      </nav>

      {/* Channels / DMs Column */}
      <aside className="flex-1 min-w-0 min-[520px]:flex-none min-[520px]:w-[clamp(140px,22vw,236px)] shrink-0 h-full bg-[#2D3341] border-r border-[#444D61] flex flex-col">
        {/* Sidebar Header */}
        <div className="min-h-13 shrink-0 px-2.5 lg:px-3.5 pt-[env(safe-area-inset-top)] border-b border-[#444D61] flex items-center justify-between gap-1.5">
          <span className="text-[13px] lg:text-[14.5px] font-semibold text-white truncate">
            {viewMode === 'dm'
              ? 'Özel Mesajlar'
              : viewMode === 'games'
                ? 'Oyun Merkezi'
                : currentServer?.name ?? 'Sunucu Seç'}
          </span>
          <div className="flex items-center gap-0.5 shrink-0">
            {viewMode === 'server' && currentServer && (
              <button
                type="button"
                onClick={() => setModal({ type: 'invite' })}
                title="Davet kodu"
                className="p-1.5 text-[#B0BACB] hover:text-white hover:bg-[#3D4557] rounded-lg transition-colors"
              >
                <UserPlus className="w-3.5 h-3.5 lg:w-4 lg:h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Menüyü kapat"
              className="min-[520px]:hidden p-1.5 text-[#B0BACB] hover:text-white hover:bg-[#3D4557] rounded-lg"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Channel or DM List */}
        <div className="flex-1 overflow-y-auto chat-scroll p-1.5 lg:p-2.5 space-y-4">
          {viewMode === 'games' ? (
            <div className="space-y-4">
              <div className="space-y-1">
                <div className="px-1.5 pb-0.5 text-[11px] font-medium text-[#94A0B5]">Oyun Lobileri</div>
                <button
                  type="button"
                  onClick={() => {
                    setGamesSection('lobbies');
                    setMobileNavOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs lg:text-[13px] font-medium transition-colors ${
                    gamesSection === 'lobbies'
                      ? 'bg-[#464F64] text-white'
                      : 'text-[#D1D8E5] hover:bg-[#3D4557] hover:text-white'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <Spade className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                    <span className="truncate">Pişti &amp; 101 Okey</span>
                  </span>
                  {gameLobbies.length > 0 && (
                    <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-emerald-500/25 text-emerald-200 font-mono-tabular">
                      {gameLobbies.length}
                    </span>
                  )}
                </button>
              </div>

              <div className="space-y-1">
                <div className="px-1.5 pb-0.5 text-[11px] font-medium text-[#94A0B5]">Küçük Oyunlar</div>
                {(
                  [
                    { id: 'reflex', label: 'Refleks', Icon: Target },
                    { id: 'snake', label: 'Yılan', Icon: Gamepad2 },
                    { id: 'xox', label: 'XOX', Icon: Grid3X3 },
                    { id: 'jump', label: 'Zıpla', Icon: Zap },
                  ] as const
                ).map(({ id, label, Icon }) => {
                  const active = gamesSection === 'mini' && miniGameTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setGamesSection('mini');
                        setMiniGameTab(id);
                        setMobileNavOpen(false);
                      }}
                      className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs lg:text-[13px] font-medium transition-colors ${
                        active
                          ? 'bg-[#464F64] text-white'
                          : 'text-[#D1D8E5] hover:bg-[#3D4557] hover:text-white'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 text-[#A8B8FF] shrink-0" />
                      <span className="truncate">{label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="space-y-1">
                <div className="px-1.5 pb-0.5 text-[11px] font-medium text-[#94A0B5]">Sıralama</div>
                <button
                  type="button"
                  onClick={() => {
                    setGamesSection('leaderboard');
                    setMobileNavOpen(false);
                    void refreshLeaderboard();
                  }}
                  className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs lg:text-[13px] font-medium transition-colors ${
                    gamesSection === 'leaderboard'
                      ? 'bg-[#464F64] text-white'
                      : 'text-[#D1D8E5] hover:bg-[#3D4557] hover:text-white'
                  }`}
                >
                  <Trophy className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="truncate">Skor Tablosu</span>
                </button>
              </div>
            </div>
          ) : viewMode === 'dm' ? (
            <div className="space-y-1">
              <div className="px-1.5 pb-1 text-[11px] font-medium text-[#94A0B5]">Sohbetler</div>
              {dmConversations.length === 0 ? (
                <div className="px-1.5 py-3 text-[11px] lg:text-xs text-[#94A0B5] leading-relaxed">
                  Bir sunucudaki üye listesinde bir kişiye tıklayarak özel sohbet başlatabilirsin.
                </div>
              ) : (
                dmConversations.map((conv) => {
                  const active = selectedChannelId === conv.channelId && !showVoiceStage;
                  const online = onlineUserIds.includes(conv.peer.id);
                  const unread = active ? 0 : unreadByChannel[conv.channelId] ?? 0;
                  return (
                    <div
                      key={conv.channelId}
                      className={`group w-full flex items-center gap-0.5 pr-1 rounded-lg transition-colors ${
                        active ? 'bg-[#464F64] text-white' : 'text-[#D1D8E5] hover:bg-[#3D4557] hover:text-white'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedChannelId(conv.channelId);
                          setShowVoiceStage(false);
                          setMobileNavOpen(false);
                        }}
                        className="flex-1 min-w-0 flex items-center gap-2 px-1.5 py-1.5 text-left"
                      >
                        <Avatar
                          name={conv.peer.displayName}
                          color={conv.peer.color}
                          size="sm"
                          online={online}
                          showPresence
                        />
                        <div className="min-w-0 flex-1">
                          <div className={`text-xs lg:text-[13px] truncate ${unread > 0 ? 'font-bold text-white' : 'font-medium'}`}>
                            {conv.peer.displayName}
                          </div>
                          <div className="hidden min-[640px]:block text-[10.5px] text-[#94A0B5] truncate">
                            {conv.lastMessage?.content || 'Henüz mesaj yok'}
                          </div>
                        </div>
                        {unread > 0 && (
                          <span
                            title={`${unread} yeni mesaj`}
                            className="px-1.5 py-0.5 min-w-[18px] text-center text-[10px] font-bold bg-[#5B73E8] text-white keep-white rounded-full leading-none shrink-0"
                          >
                            {unread > 99 ? '99+' : unread}
                          </span>
                        )}
                      </button>
                      {online && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCallUser(conv.peer);
                          }}
                          title={`${conv.peer.displayName} kullanıcısını ara`}
                          aria-label={`${conv.peer.displayName} kullanıcısını ara`}
                          className="p-1 text-emerald-400 hover:text-emerald-300 hover:bg-emerald-500/15 rounded-lg transition-colors shrink-0"
                        >
                          <PhoneCall className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          ) : (
            <>
              {/* Text Channels */}
              <div>
                <div className="flex items-center justify-between px-1.5 mb-1">
                  <span className="text-[11px] font-medium text-[#94A0B5] truncate">Metin Kanalları</span>
                  {isServerOwner && (
                    <button
                      type="button"
                      onClick={() => setModal({ type: 'channel', defaultType: 'text' })}
                      title="Metin kanalı ekle"
                      className="p-0.5 text-[#94A0B5] hover:text-white rounded shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <div className="space-y-0.5">
                  {textChannels.map((ch) => {
                    const active = !showVoiceStage && activeTextChannel?.id === ch.id;
                    const unread = active ? 0 : unreadByChannel[ch.id] ?? 0;
                    return (
                      <div
                        key={ch.id}
                        className={`group flex items-center rounded-lg transition-colors ${
                          active
                            ? 'bg-[#464F64] text-white'
                            : unread > 0
                              ? 'text-white font-semibold hover:bg-[#3D4557]'
                              : 'text-[#B0BACB] hover:bg-[#3D4557] hover:text-white'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedChannelId(ch.id);
                            setShowVoiceStage(false);
                            setMobileNavOpen(false);
                          }}
                          className="flex-1 min-w-0 flex items-center gap-1.5 lg:gap-2 px-2 py-1.5 text-xs lg:text-[13.5px] text-left"
                        >
                          <Hash className={`w-3.5 h-3.5 lg:w-4 lg:h-4 shrink-0 ${unread > 0 ? 'text-[#A8B8FF]' : 'text-[#94A0B5]'}`} />
                          <span className="truncate flex-1">{ch.name}</span>
                          {unread > 0 && (
                            <span
                              title={`${unread} yeni mesaj`}
                              className="px-1.5 py-0.5 min-w-[18px] text-center text-[10px] font-bold bg-[#5B73E8] text-white keep-white rounded-full leading-none shrink-0"
                            >
                              {unread > 99 ? '99+' : unread}
                            </span>
                          )}
                        </button>
                        {canManageChannels && (
                          <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 flex items-center mr-0.5 transition-opacity shrink-0">
                            <button
                              type="button"
                              onClick={() => setModal({ type: 'edit-channel', channel: ch })}
                              title="Kanalı düzenle"
                              aria-label="Kanalı düzenle"
                              className="p-1 text-[#94A0B5] hover:text-white transition-colors"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            {textChannels.length > 1 && (
                              <button
                                type="button"
                                onClick={() => void handleDeleteChannel(ch.id)}
                                title="Kanalı sil"
                                aria-label="Kanalı sil"
                                className="p-1 text-[#94A0B5] hover:text-red-300 transition-colors"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Voice Channels */}
              <div>
                <div className="flex items-center justify-between px-1.5 mb-1">
                  <span className="text-[11px] font-medium text-[#94A0B5] truncate">Ses Kanalları</span>
                  {isServerOwner && (
                    <button
                      type="button"
                      onClick={() => setModal({ type: 'channel', defaultType: 'voice' })}
                      title="Ses kanalı ekle"
                      className="p-0.5 text-[#94A0B5] hover:text-white rounded shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <div className="space-y-0.5">
                  {voiceChannels.map((ch) => {
                    const participants = voiceRooms[ch.id] ?? [];
                    const joined = activeVoiceChannelId === ch.id;
                    return (
                      <div key={ch.id}>
                        <div
                          className={`group flex items-center rounded-lg transition-colors ${
                            joined ? 'bg-[#464F64] text-white' : 'text-[#B0BACB] hover:bg-[#3D4557] hover:text-white'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => void joinVoiceChannel(ch)}
                            className="flex-1 min-w-0 flex items-center gap-1.5 lg:gap-2 px-2 py-1.5 text-xs lg:text-[13.5px] text-left"
                          >
                            <Volume2
                              className={`w-3.5 h-3.5 lg:w-4 lg:h-4 shrink-0 ${
                                joined ? 'text-emerald-400' : 'text-[#94A0B5]'
                              }`}
                            />
                            <span className="truncate">{ch.name}</span>
                            {participants.length > 0 && (
                              <span className="ml-auto text-[10.5px] font-mono-tabular text-[#B0BACB]">
                                {participants.length}
                              </span>
                            )}
                          </button>
                          {canManageChannels && (
                            <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 flex items-center mr-0.5 transition-opacity shrink-0">
                              <button
                                type="button"
                                onClick={() => setModal({ type: 'edit-channel', channel: ch })}
                                title="Kanalı düzenle"
                                aria-label="Kanalı düzenle"
                                className="p-1 text-[#94A0B5] hover:text-white transition-colors"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteChannel(ch.id)}
                                title="Kanalı sil"
                                aria-label="Kanalı sil"
                                className="p-1 text-[#94A0B5] hover:text-red-300 transition-colors"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </div>
                        {participants.length > 0 && (
                          <div className="ml-4 lg:ml-6 mt-1 mb-1.5 space-y-1">
                            {participants.map((p) => {
                              const isSpeaking =
                                !p.muted && !p.reconnecting && speakingSocketIds.includes(p.socketId);
                              return (
                                <div key={p.socketId} className="flex items-center gap-1.5 px-1.5 py-0.5 text-[11px] lg:text-xs text-[#D1D8E5]">
                                  <div
                                    className={`rounded-full shrink-0 transition-all duration-150 ${
                                      isSpeaking
                                        ? 'ring-2 ring-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.8)]'
                                        : ''
                                    }`}
                                  >
                                    <Avatar name={p.displayName} color={p.color} size="xs" />
                                  </div>
                                  <span
                                    className={`truncate flex-1 rounded px-1 py-0.5 transition-all duration-150 ${
                                      isSpeaking
                                        ? 'text-emerald-100 bg-emerald-500/15 ring-1 ring-emerald-400/70 shadow-[0_0_10px_rgba(52,211,153,0.45)] font-medium'
                                        : ''
                                    }`}
                                  >
                                    {p.displayName}
                                  </span>
                                  {p.screenSharing && (
                                    <MonitorUp className="w-3 h-3 text-emerald-400 shrink-0" />
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Connected Voice Controls */}
        {activeVoiceChannel && (
          <VoiceBar
            channelName={activeVoiceChannel.name}
            muted={muted}
            deafened={deafened}
            isScreenSharing={Boolean(localScreenStream)}
            onToggleMute={toggleMute}
            onToggleDeafen={toggleDeafen}
            onToggleScreenShare={toggleScreenShare}
            onOpenAudioSettings={() => setModal({ type: 'audio-settings' })}
            onLeave={leaveVoiceChannel}
          />
        )}

        {/* Current User Footer */}
        <div className="shrink-0 h-13 px-1.5 lg:px-2.5 bg-[#272C38] border-t border-[#444D61] flex items-center gap-1 lg:gap-1.5">
          <button
            type="button"
            onClick={() => setModal({ type: 'profile' })}
            className="flex-1 min-w-0 flex items-center gap-1.5 lg:gap-2 p-1 rounded-lg hover:bg-[#343B4A] transition-colors text-left"
          >
            <Avatar name={user.displayName} color={user.color} size="sm" online showPresence />
            <div className="min-w-0 flex-1">
              <div className="text-[11.5px] lg:text-xs font-semibold text-white truncate">{user.displayName}</div>
              <div className="hidden min-[680px]:block text-[10.5px] text-[#94A0B5] truncate">
                {user.statusText || `@${user.username}`}
              </div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setModal({ type: 'theme' })}
            title="Tema değiştir"
            aria-label="Tema değiştir"
            className="p-1 lg:p-1.5 text-[#B0BACB] hover:text-white hover:bg-[#3D4557] rounded-lg transition-colors shrink-0"
          >
            <Palette className="w-3.5 h-3.5 lg:w-4 lg:h-4" />
          </button>
          <button
            type="button"
            onClick={() => setModal({ type: 'profile' })}
            title="Profil ayarları"
            aria-label="Profil ayarları"
            className="p-1 lg:p-1.5 text-[#B0BACB] hover:text-white hover:bg-[#3D4557] rounded-lg transition-colors shrink-0"
          >
            <Settings className="w-3.5 h-3.5 lg:w-4 lg:h-4" />
          </button>
          <button
            type="button"
            onClick={handleLogout}
            title="Çıkış yap"
            aria-label="Çıkış yap"
            className="p-1 lg:p-1.5 text-[#B0BACB] hover:text-red-300 hover:bg-[#3D4557] rounded-lg transition-colors shrink-0"
          >
            <LogOut className="w-3.5 h-3.5 lg:w-4 lg:h-4" />
          </button>
        </div>
        <div className="shrink-0 h-[env(safe-area-inset-bottom)] bg-[#272C38]" />
      </aside>
    </div>
  );

  return (
    <div className="h-dvh w-full max-w-[100vw] overflow-hidden flex bg-[#343B4A] text-[#EEF2F7]">
      {/* Desktop Sidebar — stays visible and scales smoothly down to 520px */}
      <div className="hidden min-[520px]:flex h-full shrink-0">{sidebarContent}</div>

      {/* Mobile Sidebar Drawer */}
      {mobileNavOpen && (
        <div
          className="min-[520px]:hidden fixed inset-0 z-40 bg-black/55 flex"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMobileNavOpen(false);
          }}
        >
          <div className="h-full w-[min(300px,calc(100vw-40px))] shadow-2xl">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 min-w-0 h-full flex overflow-hidden">
        {showVoiceStage && activeVoiceChannel ? (
          <VoiceStage
            channelName={activeVoiceChannel.name}
            participants={voiceRooms[activeVoiceChannel.id] ?? []}
            muted={muted}
            deafened={deafened}
            isScreenSharing={Boolean(localScreenStream)}
            screenShares={(() => {
              const entries: ScreenShareEntry[] = [];
              if (localScreenStream) {
                entries.push({
                  socketId: 'local',
                  displayName: user.displayName,
                  stream: localScreenStream,
                  isLocal: true,
                });
              }
              const participants = voiceRooms[activeVoiceChannel.id] ?? [];
              for (const [sid, stream] of Object.entries(remoteScreenStreams)) {
                const match = participants.find((p) => p.socketId === sid);
                entries.push({
                  socketId: sid,
                  displayName: match?.displayName ?? 'Katılımcı',
                  stream,
                  isLocal: false,
                });
              }
              return entries;
            })()}
            micError={micError}
            livekitConfigured={Boolean(health?.livekitConfigured)}
            turnConfigured={turnConfigured}
            mySocketId={mySocketId}
            peerStates={peerStates}
            speakingSocketIds={speakingSocketIds}
            chatMessages={voiceMessages}
            chatTypingNames={voiceTypingNames}
            currentUserId={user.id}
            token={token}
            onSendChatMessage={async ({ content, attachment }) => {
              const targetId = activeVoiceChannel.id;
              const res = await apiFetch<{ message: Message }>(
                `/api/channels/${targetId}/messages`,
                {
                  method: 'POST',
                  token,
                  body: JSON.stringify({ content, attachment: attachment ?? null }),
                }
              );
              setMessagesByChannel((prev) => {
                const list = prev[targetId] ?? [];
                if (list.some((item) => item.id === res.message.id)) return prev;
                return { ...prev, [targetId]: [...list, res.message] };
              });
            }}
            onChatTyping={(isTyping) => {
              socketRef.current?.emit(
                isTyping ? 'typing:start' : 'typing:stop',
                activeVoiceChannel.id
              );
            }}
            onReconnectVoice={() => void reconnectVoice()}
            onToggleMute={toggleMute}
            onToggleDeafen={toggleDeafen}
            onToggleScreenShare={toggleScreenShare}
            onOpenAudioSettings={() => setModal({ type: 'audio-settings' })}
            onLeave={leaveVoiceChannel}
            onOpenMobileNav={() => setMobileNavOpen(true)}
            showMembers={showMembers || mobileMembersOpen}
            onToggleMembers={() => {
              if (window.innerWidth < 768) {
                setMobileMembersOpen((v) => !v);
              } else {
                setShowMembers((v) => !v);
              }
            }}
          />
        ) : viewMode === 'games' ? (
          <GamesHub
            currentUser={user}
            section={gamesSection}
            miniGameTab={miniGameTab}
            onChangeMiniGameTab={setMiniGameTab}
            onChangeSection={(sec) => {
              setGamesSection(sec);
              if (sec === 'leaderboard') void refreshLeaderboard();
            }}
            lobbies={gameLobbies}
            activeGameState={activeGameState}
            leaderboard={leaderboard}
            loadingLeaderboard={loadingLeaderboard}
            gameError={gameError}
            onRefreshLeaderboard={() => void refreshLeaderboard()}
            onScoreSubmit={handleSubmitMiniGameScore}
            onCreateLobby={(payload) => {
              setGameError('');
              socketRef.current?.emit('games:lobby:create', payload, (res: { ok?: boolean; error?: string }) => {
                if (res && !res.ok && res.error) setGameError(res.error);
              });
            }}
            onJoinLobby={(lobbyId, seatIndex) => {
              setGameError('');
              socketRef.current?.emit(
                'games:lobby:join',
                { lobbyId, seatIndex },
                (res: { ok?: boolean; error?: string }) => {
                  if (res && !res.ok && res.error) setGameError(res.error);
                }
              );
            }}
            onSwitchSeat={(lobbyId, seatIndex) => {
              setGameError('');
              socketRef.current?.emit(
                'games:lobby:switch-seat',
                { lobbyId, seatIndex },
                (res: { ok?: boolean; error?: string }) => {
                  if (res && !res.ok && res.error) setGameError(res.error);
                }
              );
            }}
            onLeaveLobby={(lobbyId) => {
              setGameError('');
              socketRef.current?.emit('games:lobby:leave', { lobbyId });
              setActiveGameState((cur) => (cur?.lobbyId === lobbyId ? null : cur));
            }}
            onStartLobby={(lobbyId, fillWithBots) => {
              setGameError('');
              socketRef.current?.emit(
                'games:lobby:start',
                { lobbyId, fillWithBots },
                (res: { ok?: boolean; error?: string }) => {
                  if (res && !res.ok && res.error) setGameError(res.error);
                }
              );
            }}
            onRematchLobby={(lobbyId) => {
              setGameError('');
              socketRef.current?.emit(
                'games:lobby:rematch',
                { lobbyId },
                (res: { ok?: boolean; error?: string }) => {
                  if (res && !res.ok && res.error) setGameError(res.error);
                }
              );
            }}
            onPistiPlay={(lobbyId, cardId) => {
              setGameError('');
              socketRef.current?.emit(
                'games:pisti:play',
                { lobbyId, cardId },
                (res: { ok?: boolean; error?: string }) => {
                  if (res && !res.ok && res.error) setGameError(res.error);
                }
              );
            }}
            onOkeyDraw={(lobbyId, from) => {
              setGameError('');
              socketRef.current?.emit(
                'games:okey:draw',
                { lobbyId, from },
                (res: { ok?: boolean; error?: string }) => {
                  if (res && !res.ok && res.error) setGameError(res.error);
                }
              );
            }}
            onOkeyOpen={(lobbyId, melds, openKind) => {
              setGameError('');
              socketRef.current?.emit(
                'games:okey:open',
                { lobbyId, melds, openKind },
                (res: { ok?: boolean; error?: string }) => {
                  if (res && !res.ok && res.error) setGameError(res.error);
                }
              );
            }}
            onOkeyLayoff={(lobbyId, meldId, tileId) => {
              setGameError('');
              socketRef.current?.emit(
                'games:okey:layoff',
                { lobbyId, meldId, tileId },
                (res: { ok?: boolean; error?: string }) => {
                  if (res && !res.ok && res.error) setGameError(res.error);
                }
              );
            }}
            onOkeyDiscard={(lobbyId, tileId) => {
              setGameError('');
              socketRef.current?.emit(
                'games:okey:discard',
                { lobbyId, tileId },
                (res: { ok?: boolean; error?: string }) => {
                  if (res && !res.ok && res.error) setGameError(res.error);
                }
              );
            }}
            onOpenMobileNav={() => setMobileNavOpen(true)}
          />
        ) : activeTextChannel ? (
          <MessageArea
            token={token}
            currentUser={user}
            channel={activeTextChannel}
            serverName={viewMode === 'server' ? currentServer?.name : undefined}
            isServerOwner={isServerOwner}
            messages={activeMessages}
            loadingMessages={loadingMessages}
            typingNames={activeTypingNames}
            showMembers={showMembers || mobileMembersOpen}
            onToggleMembers={() => {
              if (window.innerWidth < 768) {
                setMobileMembersOpen((v) => !v);
              } else {
                setShowMembers((v) => !v);
              }
            }}
            onOpenMobileNav={() => setMobileNavOpen(true)}
            onOpenInvite={viewMode === 'server' && currentServer ? () => setModal({ type: 'invite' }) : undefined}
            onSendMessage={async ({ content, attachment, replyToId }) => {
              const res = await apiFetch<{ message: Message }>(
                `/api/channels/${activeTextChannel.id}/messages`,
                {
                  method: 'POST',
                  token,
                  body: JSON.stringify({ content, attachment, replyToId }),
                }
              );
              setMessagesByChannel((prev) => {
                const list = prev[activeTextChannel.id] ?? [];
                if (list.some((m) => m.id === res.message.id)) return prev;
                return { ...prev, [activeTextChannel.id]: [...list, res.message] };
              });
            }}
            onEditMessage={async (messageId, content) => {
              await apiFetch(`/api/messages/${messageId}`, {
                method: 'PATCH',
                token,
                body: JSON.stringify({ content }),
              });
            }}
            onDeleteMessage={async (messageId) => {
              await apiFetch(`/api/messages/${messageId}`, { method: 'DELETE', token });
            }}
            onToggleReaction={async (messageId, emoji) => {
              await apiFetch(`/api/messages/${messageId}/reactions`, {
                method: 'POST',
                token,
                body: JSON.stringify({ emoji }),
              });
            }}
            onTypingChange={(isTyping) => {
              socketRef.current?.emit(isTyping ? 'typing:start' : 'typing:stop', activeTextChannel.id);
            }}
          />
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <div className="w-12 h-12 rounded-2xl bg-[#2D3341] border border-[#444D61] flex items-center justify-center mb-4">
              <AtSign className="w-6 h-6 text-[#B0BACB]" />
            </div>
            <h2 className="text-lg font-semibold text-white mb-1">
              {viewMode === 'dm' ? 'Özel mesaj seçilmedi' : 'Kanal seçilmedi'}
            </h2>
            <p className="text-sm text-[#B0BACB] max-w-sm">
              {viewMode === 'dm'
                ? 'Sol menüden bir sohbet seç veya bir sunucudaki üyeye tıklayarak yeni mesaj başlat.'
                : 'Soldaki listeden bir metin ya da ses kanalı seçerek başlayabilirsin.'}
            </p>
          </div>
        )}

        {/* Right Members Sidebar (fluid on md+) & Drawer (< md) — visible in both text & voice rooms */}
        {viewMode === 'server' && currentServer && (
          <>
            {showMembers && (
              <aside className="hidden md:flex w-[clamp(136px,18vw,224px)] shrink-0 h-full bg-[#2D3341] border-l border-[#444D61] flex-col">
                <div className="h-13 shrink-0 px-2.5 lg:px-3.5 border-b border-[#444D61] flex items-center justify-between">
                  <span className="text-[11px] lg:text-xs font-semibold text-[#B0BACB] truncate">
                    Üyeler · {currentServer.members.length}
                  </span>
                </div>
                <div className="flex-1 overflow-y-auto chat-scroll p-2 lg:p-3 space-y-4">
                  {onlineMembers.length > 0 && (
                    <div>
                      <div className="px-1.5 mb-1.5 text-[10.5px] font-medium text-[#94A0B5] truncate">
                        Çevrimiçi · {onlineMembers.length}
                      </div>
                      <div className="space-y-0.5">
                        {onlineMembers.map((member) => (
                          <div
                            key={member.id}
                            className="group w-full flex items-center gap-0.5 pr-0.5 rounded-lg hover:bg-[#3D4557] transition-colors"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                member.id === user.id
                                  ? setModal({ type: 'profile' })
                                  : void handleOpenDm(member)
                              }
                              className="flex-1 min-w-0 flex items-center gap-2 px-1.5 py-1.5 text-left"
                            >
                              <Avatar name={member.displayName} color={member.color} size="sm" online showPresence />
                              <div className="min-w-0 flex-1">
                                <div className="text-xs lg:text-[13px] font-medium text-[#EEF2F7] truncate">
                                  {member.displayName}
                                </div>
                                {member.statusText && (
                                  <div className="hidden lg:block text-[10.5px] text-[#94A0B5] truncate">{member.statusText}</div>
                                )}
                              </div>
                            </button>
                            {member.id !== user.id && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleCallUser(member);
                                }}
                                title={`${member.displayName} kullanıcısını ara`}
                                aria-label={`${member.displayName} kullanıcısını ara`}
                                className="p-1 text-emerald-400 hover:text-emerald-300 hover:bg-emerald-500/15 rounded-lg transition-colors shrink-0"
                              >
                                <PhoneCall className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {offlineMembers.length > 0 && (
                    <div>
                      <div className="px-1.5 mb-1.5 text-[10.5px] font-medium text-[#94A0B5] truncate">
                        Çevrimdışı · {offlineMembers.length}
                      </div>
                      <div className="space-y-0.5">
                        {offlineMembers.map((member) => (
                          <button
                            key={member.id}
                            type="button"
                            onClick={() => void handleOpenDm(member)}
                            className="w-full flex items-center gap-2 px-1.5 py-1.5 rounded-lg hover:bg-[#3D4557] text-left opacity-70 hover:opacity-100 transition-all"
                          >
                            <Avatar name={member.displayName} color={member.color} size="sm" online={false} showPresence />
                            <div className="min-w-0 flex-1">
                              <div className="text-xs lg:text-[13px] text-[#D1D8E5] truncate">{member.displayName}</div>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </aside>
            )}

            {mobileMembersOpen && (
              <div
                className="md:hidden fixed inset-0 z-40 bg-black/55 flex justify-end"
                onMouseDown={(e) => {
                  if (e.target === e.currentTarget) setMobileMembersOpen(false);
                }}
              >
                <aside className="w-[min(270px,calc(100vw-48px))] h-full bg-[#2D3341] border-l border-[#444D61] flex flex-col shadow-2xl">
                  <div className="min-h-13 shrink-0 px-3.5 pt-[env(safe-area-inset-top)] border-b border-[#444D61] flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#B0BACB]">
                      Üyeler · {currentServer.members.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => setMobileMembersOpen(false)}
                      aria-label="Üyeleri kapat"
                      className="p-1.5 text-[#B0BACB] hover:text-white hover:bg-[#3D4557] rounded-lg"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="flex-1 overflow-y-auto chat-scroll p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] space-y-4">
                    {onlineMembers.length > 0 && (
                      <div>
                        <div className="px-2 mb-1.5 text-[11px] font-medium text-[#94A0B5]">
                          Çevrimiçi · {onlineMembers.length}
                        </div>
                        <div className="space-y-0.5">
                          {onlineMembers.map((member) => (
                            <div
                              key={member.id}
                              className="w-full flex items-center gap-1 pr-1 rounded-lg hover:bg-[#3D4557] transition-colors"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setMobileMembersOpen(false);
                                  if (member.id === user.id) setModal({ type: 'profile' });
                                  else void handleOpenDm(member);
                                }}
                                className="flex-1 min-w-0 flex items-center gap-2 px-2 py-1.5 text-left"
                              >
                                <Avatar name={member.displayName} color={member.color} size="sm" online showPresence />
                                <div className="min-w-0 flex-1">
                                  <div className="text-sm font-medium text-[#EEF2F7] truncate">
                                    {member.displayName}
                                  </div>
                                  {member.statusText && (
                                    <div className="text-[11px] text-[#94A0B5] truncate">{member.statusText}</div>
                                  )}
                                </div>
                              </button>
                              {member.id !== user.id && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setMobileMembersOpen(false);
                                    handleCallUser(member);
                                  }}
                                  title={`${member.displayName} kullanıcısını ara`}
                                  aria-label={`${member.displayName} kullanıcısını ara`}
                                  className="p-1.5 text-emerald-400 hover:text-emerald-300 hover:bg-emerald-500/15 rounded-lg transition-colors shrink-0"
                                >
                                  <PhoneCall className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {offlineMembers.length > 0 && (
                      <div>
                        <div className="px-2 mb-1.5 text-[11px] font-medium text-[#94A0B5]">
                          Çevrimdışı · {offlineMembers.length}
                        </div>
                        <div className="space-y-0.5">
                          {offlineMembers.map((member) => (
                            <button
                              key={member.id}
                              type="button"
                              onClick={() => {
                                setMobileMembersOpen(false);
                                void handleOpenDm(member);
                              }}
                              className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-[#3D4557] text-left opacity-70 hover:opacity-100 transition-all"
                            >
                              <Avatar name={member.displayName} color={member.color} size="sm" online={false} showPresence />
                              <div className="min-w-0 flex-1">
                                <div className="text-sm text-[#D1D8E5] truncate">{member.displayName}</div>
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </aside>
              </div>
            )}
          </>
        )}
      </main>

      {/* Modals */}
      {modal?.type === 'server' && (
        <ServerActionModal
          onClose={() => setModal(null)}
          onCreate={handleCreateServer}
          onJoin={handleJoinServer}
        />
      )}
      {modal?.type === 'channel' && (
        <CreateChannelModal
          defaultType={modal.defaultType}
          onClose={() => setModal(null)}
          onCreate={handleCreateChannel}
        />
      )}
      {modal?.type === 'edit-channel' && (
        <EditChannelModal
          channel={modal.channel}
          canDelete={
            modal.channel.type === 'voice' || textChannels.length > 1
          }
          onClose={() => setModal(null)}
          onSave={handleUpdateChannel}
          onDelete={handleDeleteChannel}
        />
      )}
      {modal?.type === 'invite' && currentServer && (
        <InviteModal
          server={currentServer}
          isOwner={currentServer.ownerId === user.id}
          onClose={() => setModal(null)}
          onRegenerate={handleRegenerateInvite}
        />
      )}
      {modal?.type === 'profile' && (
        <ProfileModal
          user={user}
          activeTheme={themeId}
          onChangeTheme={handleChangeTheme}
          onPrepareUpdate={handlePrepareUpdate}
          onClose={() => setModal(null)}
          onSave={handleSaveProfile}
        />
      )}
      {modal?.type === 'theme' && (
        <ThemeModal
          activeTheme={themeId}
          onSelect={handleChangeTheme}
          onClose={() => setModal(null)}
        />
      )}
      {modal?.type === 'share-screen' && (
        <ShareScreenModal
          onCancel={() => setModal(null)}
          onStartShare={(options) => void startScreenShare(options)}
        />
      )}
      {modal?.type === 'audio-settings' && (
        <AudioSettingsModal
          settings={audioSettings}
          onChange={setAudioSettings}
          onClose={() => setModal(null)}
        />
      )}

      {/* Bottom-right desktop call & message notifications */}
      <MessageNotificationStack
        items={messageToasts}
        hasBottomCallToast={Boolean(incomingCall || outgoingCall || callNotice)}
        onOpen={(item) => focusChannelById(item.channelId, item.isDm, item.id)}
        onDismiss={dismissMessageToast}
      />
      {incomingCall && (
        <IncomingCallToast
          call={incomingCall}
          onAccept={handleAcceptCall}
          onReject={handleRejectCall}
        />
      )}
      {!incomingCall && outgoingCall && (
        <OutgoingCallToast call={outgoingCall} onCancel={handleCancelCall} />
      )}
      {!incomingCall && !outgoingCall && callNotice && (
        <CallStatusToast message={callNotice} />
      )}

      {/* Hidden mounted container for remote WebRTC audio playback (prevents background throttling) */}
      <div ref={remoteAudioContainerRef} className="sr-only" aria-hidden="true" />
    </div>
  );
}
