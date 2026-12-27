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
} from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { Avatar } from './components/Avatar';
import { MessageArea } from './components/MessageArea';
import { VoiceBar, VoiceStage, type ScreenShareEntry } from './components/VoiceRoom';
import {
  ShareScreenModal,
  AudioSettingsModal,
  type AudioSettings,
} from './components/VoiceModals';
import {
  IncomingCallToast,
  OutgoingCallToast,
  CallStatusToast,
} from './components/CallNotification';
import {
  ServerActionModal,
  CreateChannelModal,
  InviteModal,
  ProfileModal,
} from './components/Modals';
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
  const [viewMode, setViewMode] = useState<'server' | 'dm'>('server');
  const [selectedServerId, setSelectedServerId] = useState<string | null>(null);
  const [selectedChannelId, setSelectedChannelId] = useState<string | null>(null);
  const [activeVoiceChannelId, setActiveVoiceChannelId] = useState<string | null>(null);
  const [showVoiceStage, setShowVoiceStage] = useState(false);

  // Messages for current channel
  const [messagesByChannel, setMessagesByChannel] = useState<Record<string, Message[]>>({});
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [typingByChannel, setTypingByChannel] = useState<Record<string, Record<string, string>>>({});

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
  const [modal, setModal] = useState<
    | null
    | { type: 'server' }
    | { type: 'channel'; defaultType: 'text' | 'voice' }
    | { type: 'invite' }
    | { type: 'profile' }
    | { type: 'share-screen' }
    | { type: 'audio-settings' }
  >(null);

  const socketRef = useRef<Socket | null>(null);
  const serversRef = useRef<ServerSummary[]>([]);
  const userRef = useRef<UserProfile | null>(null);
  const joinVoiceChannelRef = useRef<((channel: Channel) => Promise<void>) | null>(null);
  const callNoticeTimerRef = useRef<number | null>(null);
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

  useEffect(() => {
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

    if (srvRes.servers.length > 0) {
      setSelectedServerId((prev) => {
        if (prev && srvRes.servers.some((s) => s.id === prev)) return prev;
        return srvRes.servers[0].id;
      });
      setSelectedChannelId((prev) => {
        if (prev) return prev;
        const firstText = srvRes.servers[0].channels.find((c) => c.type === 'text');
        return firstText?.id ?? null;
      });
    }
  }, []);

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
          pc.addTrack(track, localStreamRef.current);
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
            senders.push(pc.addTrack(track, localScreenStreamRef.current));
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

      const attachAudioTrack = (stream: MediaStream, track: MediaStreamTrack, isScreenAudio: boolean) => {
        const audioKey = isScreenAudio ? `${targetSocketId}:screen` : targetSocketId;
        const prevTrackId = remoteAudioTrackIdsRef.current.get(audioKey);
        if (prevTrackId === track.id && remoteAudiosRef.current.has(audioKey)) {
          return;
        }
        remoteAudioTrackIdsRef.current.set(audioKey, track.id);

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
        audio.srcObject = stream;

        // Route incoming audio through Web Audio mixer for gain sliders & auto-ducking.
        // Only mute the <audio> element when AudioContext is actively running to prevent silence or echo.
        try {
          const ctx = audioCtxRef.current;
          if (ctx && ctx.state !== 'closed') {
            if (ctx.state === 'suspended') {
              void ctx.resume().then(() => syncAudioElementRouting()).catch(() => undefined);
            }
            disconnectRemoteAudioNodes(audioKey);
            const source = ctx.createMediaStreamSource(stream);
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
          setRemoteScreenStreams((prev) => ({ ...prev, [targetSocketId]: stream }));
          event.track.onended = () => {
            setRemoteScreenStreams((prev) => {
              const next = { ...prev };
              delete next[targetSocketId];
              return next;
            });
          };
          stream.onremovetrack = (ev) => {
            if (ev.track.kind === 'video' && stream.getVideoTracks().length === 0) {
              setRemoteScreenStreams((prev) => {
                const next = { ...prev };
                delete next[targetSocketId];
                return next;
              });
            }
          };
          return;
        }

        const knownScreenId = peerScreenStreamIdsRef.current.get(targetSocketId);
        const isScreenAudio =
          stream.getVideoTracks().length > 0 ||
          Boolean(knownScreenId && stream.id === knownScreenId);

        attachAudioTrack(stream, event.track, isScreenAudio);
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
    [cleanupSinglePeer, disconnectRemoteAudioNodes, sendOfferToPeer, syncAudioElementRouting]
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
        }
      }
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

    socket.on('channel:deleted', (payload: { serverId: string; channelId: string }) => {
      setServers((prev) =>
        prev.map((s) =>
          s.id === payload.serverId
            ? { ...s, channels: s.channels.filter((c) => c.id !== payload.channelId) }
            : s
        )
      );
      setSelectedChannelId((cur) => (cur === payload.channelId ? null : cur));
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
    userRef.current = user;
  }, [user]);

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
    releaseWakeLock();
    stopBackgroundAudioKeepAlive();
    cleanupVoicePeers();
    socketRef.current?.emit('voice:leave');
    setActiveVoiceChannelId(null);
    setShowVoiceStage(false);
    setMicError('');
  }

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

  async function startScreenShare(includeAudio: boolean) {
    setModal(null);
    setMicError('');
    const channelId = activeVoiceChannelIdRef.current;
    if (!channelId) return;

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
      setMicError('Bu tarayıcı ekran paylaşımını desteklemiyor. Masaüstünde Chrome, Edge veya Firefox kullanabilirsiniz.');
      return;
    }

    let screenStream: MediaStream;
    try {
      screenStream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 30, max: 30 } },
        audio: includeAudio
          ? {
              echoCancellation: false,
              noiseSuppression: false,
              autoGainControl: false,
            }
          : false,
      });
    } catch {
      if (includeAudio) {
        try {
          screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
        } catch {
          setMicError('Ekran paylaşımı iptal edildi veya tarayıcı izni verilmedi.');
          return;
        }
      } else {
        setMicError('Ekran paylaşımı iptal edildi veya tarayıcı izni verilmedi.');
        return;
      }
    }

    localScreenStreamRef.current = screenStream;
    setLocalScreenStream(screenStream);
    setShowVoiceStage(true);

    const videoTrack = screenStream.getVideoTracks()[0];
    if (videoTrack) {
      videoTrack.onended = () => {
        stopScreenShare();
      };
    }

    for (const [targetSocketId, pc] of peerConnectionsRef.current.entries()) {
      const senders: RTCRtpSender[] = [];
      for (const track of screenStream.getTracks()) {
        senders.push(pc.addTrack(track, screenStream));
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

  async function handleDeleteChannel(channelId: string) {
    if (!token) return;
    await apiFetch(`/api/channels/${channelId}`, { method: 'DELETE', token });
  }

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
      <div className="min-h-dvh h-dvh w-full bg-[#111318] text-[#9AA4B8] flex flex-col items-center justify-center gap-3">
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
  const canDeleteChannels = Boolean(currentServer && currentServer.ownerId === user.id);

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
        className="w-15 sm:w-17 shrink-0 h-full bg-[#111318] border-r border-[#232834] flex flex-col items-center pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] gap-2 overflow-y-auto chat-scroll"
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
          className={`w-11 h-11 rounded-2xl flex items-center justify-center transition-all shrink-0 overflow-hidden ${
            viewMode === 'dm'
              ? 'ring-2 ring-emerald-400/80 shadow-[0_0_16px_rgba(52,211,153,0.35)] rounded-xl'
              : 'hover:ring-2 hover:ring-[#4F6BF6]/60'
          }`}
        >
          <img src="/duman-logo.png" alt="Duman" className="w-11 h-11 object-cover" />
        </button>

        <div className="w-7 h-px bg-[#2B313E] my-1 shrink-0" />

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
              className={`w-11 h-11 rounded-2xl flex items-center justify-center text-xs font-bold text-white transition-all shrink-0 ${
                active ? 'ring-2 ring-white ring-offset-2 ring-offset-[#111318] rounded-xl' : 'opacity-85 hover:opacity-100'
              }`}
              style={{ backgroundColor: srv.color }}
            >
              {srv.iconText}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setModal({ type: 'server' })}
          title="Sunucu oluştur veya katıl"
          aria-label="Sunucu oluştur veya katıl"
          className="w-11 h-11 rounded-2xl bg-[#1D212B] hover:bg-[#2A303E] text-[#9AA4B8] hover:text-emerald-400 flex items-center justify-center transition-colors shrink-0 mt-1"
        >
          <Plus className="w-5 h-5" />
        </button>
      </nav>

      {/* Channels / DMs Column */}
      <aside className="flex-1 min-w-0 sm:flex-none sm:w-61 shrink-0 h-full bg-[#171A21] border-r border-[#2B313E] flex flex-col">
        {/* Sidebar Header */}
        <div className="min-h-14 shrink-0 px-4 pt-[env(safe-area-inset-top)] border-b border-[#2B313E] flex items-center justify-between gap-2">
          <span className="text-[15px] font-semibold text-white truncate">
            {viewMode === 'dm' ? 'Özel Mesajlar' : currentServer?.name ?? 'Sunucu Seç'}
          </span>
          <div className="flex items-center gap-1">
            {viewMode === 'server' && currentServer && (
              <button
                type="button"
                onClick={() => setModal({ type: 'invite' })}
                title="Davet kodu"
                className="p-1.5 text-[#9AA4B8] hover:text-white hover:bg-[#252A35] rounded-lg transition-colors"
              >
                <UserPlus className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Menüyü kapat"
              className="lg:hidden p-1.5 text-[#9AA4B8] hover:text-white hover:bg-[#252A35] rounded-lg"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Channel or DM List */}
        <div className="flex-1 overflow-y-auto chat-scroll p-2.5 space-y-5">
          {viewMode === 'dm' ? (
            <div className="space-y-1">
              <div className="px-2 pb-1 text-xs font-medium text-[#7F8B9F]">Sohbetler</div>
              {dmConversations.length === 0 ? (
                <div className="px-2 py-4 text-xs text-[#7F8B9F] leading-relaxed">
                  Bir sunucudaki üye listesinde bir kişiye tıklayarak özel sohbet başlatabilirsin.
                </div>
              ) : (
                dmConversations.map((conv) => {
                  const active = selectedChannelId === conv.channelId && !showVoiceStage;
                  const online = onlineUserIds.includes(conv.peer.id);
                  return (
                    <div
                      key={conv.channelId}
                      className={`group w-full flex items-center gap-1 pr-1.5 rounded-lg transition-colors ${
                        active ? 'bg-[#252A35] text-white' : 'text-[#A7B1C4] hover:bg-[#1F242E] hover:text-white'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedChannelId(conv.channelId);
                          setShowVoiceStage(false);
                          setMobileNavOpen(false);
                        }}
                        className="flex-1 min-w-0 flex items-center gap-2.5 px-2 py-2 text-left"
                      >
                        <Avatar
                          name={conv.peer.displayName}
                          color={conv.peer.color}
                          size="sm"
                          online={online}
                          showPresence
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-medium truncate">{conv.peer.displayName}</div>
                          <div className="text-[11px] text-[#7F8B9F] truncate">
                            {conv.lastMessage?.content || 'Henüz mesaj yok'}
                          </div>
                        </div>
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
                          className="p-1.5 text-emerald-400 hover:text-emerald-300 hover:bg-emerald-500/15 rounded-lg transition-colors shrink-0"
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
                <div className="flex items-center justify-between px-2 mb-1">
                  <span className="text-xs font-medium text-[#7F8B9F]">Metin Kanalları</span>
                  {isServerOwner && (
                    <button
                      type="button"
                      onClick={() => setModal({ type: 'channel', defaultType: 'text' })}
                      title="Metin kanalı ekle"
                      className="p-0.5 text-[#7F8B9F] hover:text-white rounded"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <div className="space-y-0.5">
                  {textChannels.map((ch) => {
                    const active = !showVoiceStage && activeTextChannel?.id === ch.id;
                    return (
                      <div
                        key={ch.id}
                        className={`group flex items-center rounded-lg transition-colors ${
                          active ? 'bg-[#252A35] text-white' : 'text-[#9AA4B8] hover:bg-[#1F242E] hover:text-white'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedChannelId(ch.id);
                            setShowVoiceStage(false);
                            setMobileNavOpen(false);
                          }}
                          className="flex-1 min-w-0 flex items-center gap-2 px-2.5 py-1.5 text-sm text-left"
                        >
                          <Hash className="w-4 h-4 shrink-0 text-[#727E94]" />
                          <span className="truncate">{ch.name}</span>
                        </button>
                        {canDeleteChannels && textChannels.length > 1 && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteChannel(ch.id)}
                            title="Kanalı sil"
                            className="opacity-0 group-hover:opacity-100 p-1.5 mr-1 text-[#7F8B9F] hover:text-red-400 transition-opacity"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Voice Channels */}
              <div>
                <div className="flex items-center justify-between px-2 mb-1">
                  <span className="text-xs font-medium text-[#7F8B9F]">Ses Kanalları</span>
                  {isServerOwner && (
                    <button
                      type="button"
                      onClick={() => setModal({ type: 'channel', defaultType: 'voice' })}
                      title="Ses kanalı ekle"
                      className="p-0.5 text-[#7F8B9F] hover:text-white rounded"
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
                            joined ? 'bg-[#252A35] text-white' : 'text-[#9AA4B8] hover:bg-[#1F242E] hover:text-white'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => void joinVoiceChannel(ch)}
                            className="flex-1 min-w-0 flex items-center gap-2 px-2.5 py-1.5 text-sm text-left"
                          >
                            <Volume2
                              className={`w-4 h-4 shrink-0 ${
                                joined ? 'text-emerald-400' : 'text-[#727E94]'
                              }`}
                            />
                            <span className="truncate">{ch.name}</span>
                            {participants.length > 0 && (
                              <span className="ml-auto text-[11px] font-mono-tabular text-[#7F8B9F]">
                                {participants.length}
                              </span>
                            )}
                          </button>
                          {canDeleteChannels && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteChannel(ch.id)}
                              title="Kanalı sil"
                              className="opacity-0 group-hover:opacity-100 p-1.5 mr-1 text-[#7F8B9F] hover:text-red-400 transition-opacity"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                        {participants.length > 0 && (
                          <div className="ml-6 mt-1 mb-1.5 space-y-1">
                            {participants.map((p) => {
                              const isSpeaking =
                                !p.muted && !p.reconnecting && speakingSocketIds.includes(p.socketId);
                              return (
                                <div key={p.socketId} className="flex items-center gap-2 px-2 py-0.5 text-xs text-[#CBD3E1]">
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
                                    className={`truncate flex-1 rounded px-1.5 py-0.5 transition-all duration-150 ${
                                      isSpeaking
                                        ? 'text-emerald-100 bg-emerald-500/15 ring-1 ring-emerald-400/70 shadow-[0_0_10px_rgba(52,211,153,0.45)] font-medium'
                                        : ''
                                    }`}
                                  >
                                    {p.displayName}
                                  </span>
                                  {p.screenSharing && (
                                    <MonitorUp className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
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
        <div className="shrink-0 h-14 px-2.5 bg-[#12151B] border-t border-[#2B313E] flex items-center gap-2">
          <button
            type="button"
            onClick={() => setModal({ type: 'profile' })}
            className="flex-1 min-w-0 flex items-center gap-2.5 p-1 rounded-lg hover:bg-[#1E222B] transition-colors text-left"
          >
            <Avatar name={user.displayName} color={user.color} size="sm" online showPresence />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-white truncate">{user.displayName}</div>
              <div className="text-[11px] text-[#7F8B9F] truncate">
                {user.statusText || `@${user.username}`}
              </div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setModal({ type: 'profile' })}
            title="Profil ayarları"
            aria-label="Profil ayarları"
            className="p-1.5 text-[#9AA4B8] hover:text-white hover:bg-[#252A35] rounded-lg transition-colors"
          >
            <Settings className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleLogout}
            title="Çıkış yap"
            aria-label="Çıkış yap"
            className="p-1.5 text-[#9AA4B8] hover:text-red-400 hover:bg-[#252A35] rounded-lg transition-colors"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
        <div className="shrink-0 h-[env(safe-area-inset-bottom)] bg-[#12151B]" />
      </aside>
    </div>
  );

  return (
    <div className="h-dvh w-full max-w-[100vw] overflow-hidden flex bg-[#1E222B] text-[#E6E9F0]">
      {/* Desktop Sidebar */}
      <div className="hidden lg:flex h-full shrink-0">{sidebarContent}</div>

      {/* Mobile Sidebar Drawer */}
      {mobileNavOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-black/65 flex"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMobileNavOpen(false);
          }}
        >
          <div className="h-full w-[min(320px,calc(100vw-40px))] shadow-2xl">{sidebarContent}</div>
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
            onSendChatMessage={async (content) => {
              const targetId = activeVoiceChannel.id;
              const res = await apiFetch<{ message: Message }>(
                `/api/channels/${targetId}/messages`,
                {
                  method: 'POST',
                  token,
                  body: JSON.stringify({ content }),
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
              if (window.innerWidth < 1280) {
                setMobileMembersOpen((v) => !v);
              } else {
                setShowMembers((v) => !v);
              }
            }}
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
              if (window.innerWidth < 1280) {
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
            <div className="w-12 h-12 rounded-2xl bg-[#252A35] flex items-center justify-center mb-4">
              <AtSign className="w-6 h-6 text-[#9AA4B8]" />
            </div>
            <h2 className="text-lg font-semibold text-white mb-1">
              {viewMode === 'dm' ? 'Özel mesaj seçilmedi' : 'Kanal seçilmedi'}
            </h2>
            <p className="text-sm text-[#8F9BB2] max-w-sm">
              {viewMode === 'dm'
                ? 'Sol menüden bir sohbet seç veya bir sunucudaki üyeye tıklayarak yeni mesaj başlat.'
                : 'Soldaki listeden bir metin ya da ses kanalı seçerek başlayabilirsin.'}
            </p>
          </div>
        )}

        {/* Right Members Sidebar (desktop) & Drawer (mobile/tablet) — visible in both text & voice rooms */}
        {viewMode === 'server' && currentServer && (
          <>
            {showMembers && (
              <aside className="hidden xl:flex w-59 shrink-0 h-full bg-[#171A21] border-l border-[#2B313E] flex-col">
                <div className="h-14 shrink-0 px-4 border-b border-[#2B313E] flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#9AA4B8]">
                    Üyeler · {currentServer.members.length}
                  </span>
                </div>
                <div className="flex-1 overflow-y-auto chat-scroll p-3 space-y-5">
                  {onlineMembers.length > 0 && (
                    <div>
                      <div className="px-2 mb-1.5 text-[11px] font-medium text-[#7F8B9F]">
                        Çevrimiçi · {onlineMembers.length}
                      </div>
                      <div className="space-y-0.5">
                        {onlineMembers.map((member) => (
                          <div
                            key={member.id}
                            className="group w-full flex items-center gap-1 pr-1 rounded-lg hover:bg-[#232833] transition-colors"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                member.id === user.id
                                  ? setModal({ type: 'profile' })
                                  : void handleOpenDm(member)
                              }
                              className="flex-1 min-w-0 flex items-center gap-2.5 px-2 py-1.5 text-left"
                            >
                              <Avatar name={member.displayName} color={member.color} size="sm" online showPresence />
                              <div className="min-w-0 flex-1">
                                <div className="text-sm font-medium text-[#E2E6EF] truncate">
                                  {member.displayName}
                                </div>
                                {member.statusText && (
                                  <div className="text-[11px] text-[#7F8B9F] truncate">{member.statusText}</div>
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
                      <div className="px-2 mb-1.5 text-[11px] font-medium text-[#7F8B9F]">
                        Çevrimdışı · {offlineMembers.length}
                      </div>
                      <div className="space-y-0.5">
                        {offlineMembers.map((member) => (
                          <button
                            key={member.id}
                            type="button"
                            onClick={() => void handleOpenDm(member)}
                            className="w-full flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-[#232833] text-left opacity-65 hover:opacity-100 transition-all"
                          >
                            <Avatar name={member.displayName} color={member.color} size="sm" online={false} showPresence />
                            <div className="min-w-0 flex-1">
                              <div className="text-sm text-[#B7C0D1] truncate">{member.displayName}</div>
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
                className="xl:hidden fixed inset-0 z-40 bg-black/65 flex justify-end"
                onMouseDown={(e) => {
                  if (e.target === e.currentTarget) setMobileMembersOpen(false);
                }}
              >
                <aside className="w-[min(280px,calc(100vw-48px))] h-full bg-[#171A21] border-l border-[#2B313E] flex flex-col shadow-2xl">
                  <div className="min-h-14 shrink-0 px-4 pt-[env(safe-area-inset-top)] border-b border-[#2B313E] flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#9AA4B8]">
                      Üyeler · {currentServer.members.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => setMobileMembersOpen(false)}
                      aria-label="Üyeleri kapat"
                      className="p-1.5 text-[#9AA4B8] hover:text-white hover:bg-[#252A35] rounded-lg"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="flex-1 overflow-y-auto chat-scroll p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] space-y-5">
                    {onlineMembers.length > 0 && (
                      <div>
                        <div className="px-2 mb-1.5 text-[11px] font-medium text-[#7F8B9F]">
                          Çevrimiçi · {onlineMembers.length}
                        </div>
                        <div className="space-y-0.5">
                          {onlineMembers.map((member) => (
                            <div
                              key={member.id}
                              className="w-full flex items-center gap-1 pr-1 rounded-lg hover:bg-[#232833] transition-colors"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setMobileMembersOpen(false);
                                  if (member.id === user.id) setModal({ type: 'profile' });
                                  else void handleOpenDm(member);
                                }}
                                className="flex-1 min-w-0 flex items-center gap-2.5 px-2 py-1.5 text-left"
                              >
                                <Avatar name={member.displayName} color={member.color} size="sm" online showPresence />
                                <div className="min-w-0 flex-1">
                                  <div className="text-sm font-medium text-[#E2E6EF] truncate">
                                    {member.displayName}
                                  </div>
                                  {member.statusText && (
                                    <div className="text-[11px] text-[#7F8B9F] truncate">{member.statusText}</div>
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
                        <div className="px-2 mb-1.5 text-[11px] font-medium text-[#7F8B9F]">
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
                              className="w-full flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-[#232833] text-left opacity-65 hover:opacity-100 transition-all"
                            >
                              <Avatar name={member.displayName} color={member.color} size="sm" online={false} showPresence />
                              <div className="min-w-0 flex-1">
                                <div className="text-sm text-[#B7C0D1] truncate">{member.displayName}</div>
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
          onClose={() => setModal(null)}
          onSave={handleSaveProfile}
        />
      )}
      {modal?.type === 'share-screen' && (
        <ShareScreenModal
          onCancel={() => setModal(null)}
          onStartShare={(includeAudio) => void startScreenShare(includeAudio)}
        />
      )}
      {modal?.type === 'audio-settings' && (
        <AudioSettingsModal
          settings={audioSettings}
          onChange={setAudioSettings}
          onClose={() => setModal(null)}
        />
      )}

      {/* Bottom-right desktop call notifications */}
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
