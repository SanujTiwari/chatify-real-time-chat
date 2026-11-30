import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import {
    PhoneIcon,
    VideoIcon,
    MicIcon,
    MicOffIcon,
    VideoOffIcon,
    LoaderIcon,
    Volume2Icon,
    MoreVerticalIcon,
    SwitchCameraIcon,
    MonitorUpIcon,
    ArrowLeftIcon,
    MessageCircleIcon,
    FlipHorizontalIcon,
} from "lucide-react";
import { useCallStore } from "../store/useCallStore";
import { useChatStore } from "../store/useChatStore";
import { usePushStore } from "../store/usePushStore";
import toast from "react-hot-toast";

/**
 * Global call overlay: incoming ring, outgoing ring, and the active call
 * (audio or video) with mic/camera controls and hang-up.
 */
function CallModal() {
    const {
        call,
        localStream,
        remoteStream,
        micEnabled,
        cameraEnabled,
        connectionState,
        signalingReconnecting,
        acceptCall,
        rejectCall,
        endCall,
        toggleMic,
        toggleCamera,
        switchCamera,
        startScreenShare,
        stopScreenShare,
        screenSharing,
        screenStream,
    } = useCallStore();
    const { endpoint: pushEndpoint, preferences } = usePushStore();
    const navigate = useNavigate();

    const [minimized, setMinimized] = useState(false);
    const [menuOpen, setMenuOpen] = useState(false);
    const [mainVideo, setMainVideo] = useState("remote");
    const [audioOutput, setAudioOutput] = useState("");
    const [audioBlocked, setAudioBlocked] = useState(false);
    const [now, setNow] = useState(Date.now());
    const [showControls, setShowControls] = useState(true);
    const [mirrorPreview, setMirrorPreview] = useState(false);
    const controlsTimeoutRef = useRef(null);
    const localVideoRef = useRef(null);
    const remoteVideoRef = useRef(null);
    const remoteAudioRef = useRef(null);

    const handleVideoTap = () => {
        if (call?.status !== "active" || call.callType !== "video" || menuOpen) return;
        setShowControls(true);
        clearTimeout(controlsTimeoutRef.current);
        controlsTimeoutRef.current = setTimeout(() => {
            setShowControls(false);
        }, 3000);
    };

    useEffect(() => {
        if (localVideoRef.current && (screenStream || localStream)) {
            localVideoRef.current.srcObject = screenStream || localStream;
            localVideoRef.current.play?.().catch((error) => {
                console.warn("Local video playback failed:", error);
            });
        }
    }, [localStream, screenStream, call?.status, minimized]);

    useEffect(() => {
        let cancelled = false;
        if (remoteVideoRef.current && remoteStream) {
            remoteVideoRef.current.srcObject = remoteStream;
            remoteVideoRef.current.play?.().catch((error) => {
                console.warn("Remote video playback failed:", error);
            });
        }
        if (remoteAudioRef.current && remoteStream) {
            remoteAudioRef.current.srcObject = remoteStream;
            remoteAudioRef.current.play().then(() => {
                if (!cancelled) setAudioBlocked(false);
            }).catch((error) => {
                console.warn("Remote audio playback blocked:", error);
                if (!cancelled) setAudioBlocked(true);
            });
            if (audioOutput && remoteAudioRef.current.setSinkId) {
                remoteAudioRef.current.setSinkId(audioOutput).catch((error) => {
                    console.error("Could not restore audio output:", error);
                    toast.error("Could not restore audio output.");
                });
            }
        }
        return () => { cancelled = true; };
    }, [remoteStream, call?.status, minimized, audioOutput]);

    useEffect(() => {
        if (!call?.connectedAt) return;
        const timer = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(timer);
    }, [call?.connectedAt]);

    useEffect(() => {
        if (call?.status !== "incoming") return;
        const ringtone = new Audio("/sounds/notification.mp3");
        ringtone.loop = true;
        ringtone.play().catch((error) => {
            console.warn("Incoming ringtone could not play:", error);
            toast("Incoming call (browser blocked the ringtone)");
        });
        let notification;
        const categoryEnabled = call.callType === "video" ? preferences?.videoCalls !== false : preferences?.voiceCalls !== false;
        if (document.hidden && !pushEndpoint && preferences?.enabled !== false && categoryEnabled &&
            "Notification" in window && Notification.permission === "granted") {
            try {
                notification = new Notification(preferences?.privacy ? "Incoming call" : `Incoming call from ${call.peerName}`, { silent: preferences?.sound === false });
            } catch (error) {
                console.warn("Desktop call notification failed:", error);
            }
        }
        return () => { ringtone.pause(); notification?.close(); };
    }, [call?.status, call?.peerName, call?.callType, pushEndpoint, preferences?.enabled, preferences?.privacy, preferences?.sound, preferences?.videoCalls, preferences?.voiceCalls]);

    useEffect(() => {
        if (!call) { setMinimized(false); setMenuOpen(false); setAudioOutput(""); setAudioBlocked(false); setMainVideo("remote"); setShowControls(true); setMirrorPreview(false); }
    }, [call]);

    useEffect(() => {
        clearTimeout(controlsTimeoutRef.current);
        setShowControls(true);
        if (call?.status === "active" && call.callType === "video" && !minimized && !menuOpen) {
            controlsTimeoutRef.current = setTimeout(() => setShowControls(false), 3000);
        }
        return () => clearTimeout(controlsTimeoutRef.current);
    }, [call?.callId, call?.status, call?.callType, minimized, menuOpen]);

    const enableAudio = async () => {
        try {
            await remoteAudioRef.current.play();
            setAudioBlocked(false);
        } catch (error) {
            console.error("Could not play call audio:", error);
            toast.error("Could not play call audio. Check your device volume and browser permissions.");
        }
    };

    const selectAudioOutput = async () => {
        if (!navigator.mediaDevices?.selectAudioOutput || !remoteAudioRef.current?.setSinkId) {
            toast.error("Audio output selection is not supported here. Use your device's audio settings.");
            return;
        }
        try {
            const device = await navigator.mediaDevices.selectAudioOutput();
            await remoteAudioRef.current.setSinkId(device.deviceId);
            setAudioOutput(device.deviceId);
        } catch (error) {
            console.error("Could not select audio output:", error);
            toast.error("Could not change audio output.");
        }
    };

    if (!call) return null;

    if (minimized) {
        return (
            <div data-theme="dark" className="fixed top-3 right-3 z-[100] bg-slate-800 border border-slate-600 rounded-xl p-3 shadow-xl flex items-center gap-3">
                <audio ref={remoteAudioRef} autoPlay />
                <span className="text-sm text-slate-100">Call with {call.peerName}</span>
                {audioBlocked && <button onClick={enableAudio} className="text-amber-300 text-sm">Enable audio</button>}
                <button onClick={() => setMinimized(false)} className="text-cyan-400 text-sm">Return to call</button>
                <button onClick={endCall} className="text-red-400" aria-label="Hang up" title="Hang up"><PhoneIcon className="size-5 rotate-[135deg]" /></button>
            </div>
        );
    }

    const isVideoCall = call.callType === "video";
    const isIncoming = call.status === "incoming";
    const isOutgoingRing = call.status === "ringing";
    const isActive = call.status === "active" || call.status === "connecting";
    const avatar = call.peerPic || "/avatar.png";
    const elapsed = call.connectedAt ? Math.max(0, Math.floor((now - call.connectedAt) / 1000)) : 0;
    const duration = `${String(Math.floor(elapsed / 60)).padStart(2, "0")}:${String(elapsed % 60).padStart(2, "0")}`;

    const statusText = isIncoming
        ? `Incoming ${isVideoCall ? "video" : "voice"} call`
        : isOutgoingRing
            ? "Ringing…"
            : signalingReconnecting || connectionState === "disconnected"
                ? "Reconnecting…"
            : connectionState === "connected" || call.status === "active"
                ? duration
                : "Connecting…";

    return (
        <div data-theme="dark" onClick={handleVideoTap} className="fixed inset-0 z-[100] bg-slate-950/95 backdrop-blur-md flex flex-col items-center justify-between p-6 pt-safe pb-safe">
            {/* Video surfaces (active video call) */}
            {isActive && isVideoCall && (
                <>
                    <video
                        ref={remoteVideoRef}
                        autoPlay
                        playsInline
                        muted
                        onClick={() => { setMainVideo("remote"); handleVideoTap(); }}
                        onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setMainVideo("remote"); handleVideoTap(); } }}
                        role="button"
                        tabIndex={0}
                        aria-label="Show friend's video in main view"
                        className={mainVideo === "remote"
                            ? "absolute inset-0 w-full h-full object-contain bg-slate-950"
                            : "absolute bottom-28 right-4 z-20 w-28 h-40 md:w-36 md:h-48 rounded-2xl object-cover bg-slate-900 border border-slate-600 cursor-pointer"}
                    />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/70 via-transparent to-slate-950/50" />
                </>
            )}
            {isActive && remoteStream && (
                <audio ref={remoteAudioRef} autoPlay />
            )}

            {isActive && (
                <div className="absolute top-5 left-5 z-20 flex items-center gap-3">
                    <button onClick={() => { setMinimized(true); }} title="Minimize call" className="p-2 rounded-full bg-slate-800 text-white hover:bg-slate-700">
                        <ArrowLeftIcon className="size-5" />
                    </button>
                </div>
            )}
            {isActive && (
                <div className="absolute top-5 right-5 z-30">
                    <button onClick={() => setMenuOpen((open) => !open)} title="More call options" aria-label="More call options" aria-expanded={menuOpen}
                        className="rounded-full bg-slate-800 p-2 text-white hover:bg-slate-700">
                        <MoreVerticalIcon className="size-5" />
                    </button>
                    {menuOpen && (
                        <div className="absolute right-0 mt-2 w-52 rounded-xl border border-slate-700 bg-slate-800 p-2 text-sm text-white shadow-xl">
                            <button onClick={() => {
                                const chat = useChatStore.getState();
                                if (chat.selectedUser?._id !== call.peerId) {
                                    const peer = [...chat.allContacts, ...chat.chats].find((user) => user._id === call.peerId);
                                    chat.setSelectedUser(peer || { _id: call.peerId, fullName: call.peerName, profilePic: call.peerPic });
                                }
                                setMenuOpen(false);
                                setMinimized(true);
                                navigate("/");
                            }} className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-slate-700">
                                <MessageCircleIcon className="size-4" />Open chat
                            </button>
                            {isVideoCall && (
                                <>
                                    <button onClick={() => { switchCamera(); setMenuOpen(false); }} className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-slate-700">
                                        <SwitchCameraIcon className="size-4" />Switch camera
                                    </button>
                                    <button onClick={() => setMirrorPreview((mirrored) => !mirrored)} aria-pressed={mirrorPreview}
                                        className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-slate-700">
                                        <FlipHorizontalIcon className="size-4" />{mirrorPreview ? "Use non-mirrored preview" : "Mirror my preview"}
                                    </button>
                                    <button onClick={() => { if (screenSharing) stopScreenShare(); else startScreenShare(); setMenuOpen(false); }}
                                        className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-slate-700">
                                        <MonitorUpIcon className="size-4" />{screenSharing ? "Stop screen sharing" : "Share screen"}
                                    </button>
                                </>
                            )}
                        </div>
                    )}
                </div>
            )}

            {/* Header / peer identity */}
            <div className="relative z-10 flex flex-col items-center mt-10">
                {(!isActive || !isVideoCall) && (
                    <div className="avatar online mb-4">
                        <div className="size-28 md:size-32 rounded-full overflow-hidden ring-4 ring-cyan-500/40 shadow-[0_0_40px_rgba(6,182,212,0.25)]">
                            <img src={avatar} alt={call.peerName} className="size-full object-cover" />
                        </div>
                    </div>
                )}
                <h2 className="text-slate-100 text-2xl font-semibold">{call.peerName}</h2>
                <p className="text-slate-300 text-sm mt-1 flex items-center gap-2">
                    {!isActive && <LoaderIcon className="size-4 animate-spin" />}
                    {statusText}
                </p>
                {audioBlocked && <button onClick={enableAudio} className="mt-3 rounded-lg bg-amber-500 px-3 py-2 text-sm text-slate-950">Tap to enable call audio</button>}
            </div>

            {/* Local preview (video calls) */}
            {isVideoCall && localStream && (
                <div onClick={() => { setMainVideo("local"); handleVideoTap(); }} role="button" tabIndex={0}
                    onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setMainVideo("local"); handleVideoTap(); } }}
                    aria-label="Show your video in main view"
                    className={isActive && mainVideo === "local"
                        ? "absolute inset-0 z-[1] bg-slate-950"
                        : "absolute bottom-28 right-4 z-20 w-28 h-40 md:w-36 md:h-48 rounded-2xl overflow-hidden border border-slate-600/60 shadow-2xl bg-slate-900 cursor-pointer"}>
                    <video
                        ref={localVideoRef}
                        autoPlay
                        playsInline
                        muted
                        className={`size-full ${isActive && mainVideo === "local" ? "object-contain" : "object-cover"} ${cameraEnabled || screenSharing ? "" : "opacity-30"} ${mirrorPreview && !screenSharing ? "-scale-x-100" : ""}`}
                    />
                    {!cameraEnabled && !screenSharing && (
                        <div className="absolute inset-0 flex items-center justify-center">
                            <VideoOffIcon className="size-6 text-slate-300" />
                        </div>
                    )}
                </div>
            )}

            {/* Controls */}
            <div className={`relative z-10 w-full max-w-md transition-opacity duration-300 ${isActive && isVideoCall && !showControls ? 'invisible opacity-0 pointer-events-none' : 'opacity-100'}`}>
                {isIncoming ? (
                    <div className="flex items-center justify-center gap-10">
                        <button
                            onClick={rejectCall}
                            className="flex flex-col items-center gap-2 text-slate-200"
                        >
                            <span className="p-4 rounded-full bg-red-600 hover:bg-red-500 transition-colors">
                                <PhoneIcon className="size-7 rotate-[135deg]" />
                            </span>
                            <span className="text-xs">Decline</span>
                        </button>
                        <button
                            onClick={acceptCall}
                            className="flex flex-col items-center gap-2 text-slate-200"
                        >
                            <span className="p-4 rounded-full bg-emerald-600 hover:bg-emerald-500 transition-colors animate-pulse">
                                {isVideoCall ? <VideoIcon className="size-7" /> : <PhoneIcon className="size-7" />}
                            </span>
                            <span className="text-xs">Accept</span>
                        </button>
                    </div>
                ) : (
                    <div className="flex items-center justify-center gap-6">
                        {isActive && (
                            <>
                                <button
                                    onClick={selectAudioOutput}
                                    title="Choose speaker or Bluetooth output"
                                    className="p-4 rounded-full bg-slate-700/80 hover:bg-slate-600 text-slate-100"
                                >
                                    <Volume2Icon className="size-6" />
                                </button>
                                <button
                                    onClick={toggleMic}
                                    title={micEnabled ? "Mute microphone" : "Unmute microphone"}
                                    className={`p-4 rounded-full transition-colors ${micEnabled
                                            ? "bg-slate-700/80 hover:bg-slate-600 text-slate-100"
                                            : "bg-slate-200 text-slate-900"
                                        }`}
                                >
                                    {micEnabled ? <MicIcon className="size-6" /> : <MicOffIcon className="size-6" />}
                                </button>
                                {isVideoCall && (
                                    <button
                                        onClick={toggleCamera}
                                        title={cameraEnabled ? "Turn camera off" : "Turn camera on"}
                                        className={`p-4 rounded-full transition-colors ${cameraEnabled
                                                ? "bg-slate-700/80 hover:bg-slate-600 text-slate-100"
                                                : "bg-slate-200 text-slate-900"
                                            }`}
                                    >
                                        {cameraEnabled ? <VideoIcon className="size-6" /> : <VideoOffIcon className="size-6" />}
                                    </button>
                                )}
                            </>
                        )}
                        <button
                            onClick={endCall}
                            title={isOutgoingRing ? "Cancel call" : "Hang up"}
                            aria-label={isOutgoingRing ? "Cancel call" : "Hang up"}
                            className="p-4 rounded-full bg-red-600 hover:bg-red-500 transition-colors text-white"
                        >
                            <PhoneIcon className="size-7 rotate-[135deg]" />
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}

export default CallModal;
