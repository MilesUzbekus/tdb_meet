/** @odoo-module **/
// TDB Meet — запись звонка (звук / видео) средствами браузера (MediaRecorder).
// Backend bundle only: кнопки видят только внутренние пользователи.
import { callActionsRegistry } from "@mail/discuss/call/common/call_actions";
import { _t } from "@web/core/l10n/translation";

const recorder = {
    active: false,
    mode: null, // "audio" | "video"
    mediaRecorder: null,
    chunks: [],
    audioCtx: null,
    dest: null,
    connected: new Set(), // stream/track ids already wired into the mix
    wireInterval: null,
    displayStream: null,
    channel: null,
    env: null,
};

function pad(n) {
    return String(n).padStart(2, "0");
}

function recordingFilename(mode) {
    const d = new Date();
    const stamp =
        `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
        ` ${pad(d.getHours())}-${pad(d.getMinutes())}`;
    return (mode === "video" ? "Запись видеозвонка " : "Запись звонка ") + stamp + ".webm";
}

// Mix every participant's audio into recorder.dest (idempotent, re-runs as
// people join/leave: streams are torn down on disconnect and new sessions
// appear in channel.rtcSessions).
function wireAudio(rtc) {
    const { audioCtx, dest, connected } = recorder;
    if (!audioCtx || !dest) {
        return;
    }
    const sessions = rtc.state.channel?.rtcSessions || [];
    for (const session of sessions) {
        const stream = session.audioStream;
        if (stream && !connected.has(stream.id) && stream.getAudioTracks().length) {
            try {
                audioCtx.createMediaStreamSource(stream).connect(dest);
                connected.add(stream.id);
            } catch {
                /* stream may be mid-teardown */
            }
        }
    }
    const selfTrack = rtc.state.audioTrack; // own mic (not on selfSession)
    if (selfTrack && !connected.has(selfTrack.id)) {
        try {
            audioCtx.createMediaStreamSource(new MediaStream([selfTrack])).connect(dest);
            connected.add(selfTrack.id);
        } catch {
            /* mic may be off */
        }
    }
}

function cleanupMedia() {
    clearInterval(recorder.wireInterval);
    recorder.wireInterval = null;
    if (recorder.displayStream) {
        for (const track of recorder.displayStream.getTracks()) {
            track.stop();
        }
        recorder.displayStream = null;
    }
    if (recorder.audioCtx) {
        recorder.audioCtx.close().catch(() => {});
        recorder.audioCtx = null;
        recorder.dest = null;
    }
    recorder.connected = new Set();
}

function reset() {
    recorder.active = false;
    recorder.mode = null;
    recorder.mediaRecorder = null;
    recorder.chunks = [];
    recorder.channel = null;
    recorder.env = null;
}

async function finalize() {
    const { chunks, mode, channel, env } = recorder;
    cleanupMedia();
    if (!chunks.length || !channel || !env) {
        reset();
        return;
    }
    const blob = new Blob(chunks, { type: mode === "video" ? "video/webm" : "audio/webm" });
    const file = new File([blob], recordingFilename(mode), { type: blob.type });
    try {
        const attachment = await env.services["mail.attachment_upload"].upload(
            channel, undefined, file
        );
        await channel.post(_t("⏹ Запись звонка"), { attachments: [attachment] });
        env.services.notification?.add(_t("Запись сохранена в чат звонка"), { type: "success" });
    } catch {
        // never lose a recording: fall back to a local download
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = file.name;
        a.click();
        URL.revokeObjectURL(url);
        env.services.notification?.add(
            _t("Не удалось загрузить запись в чат — файл скачан на компьютер"),
            { type: "warning" }
        );
    }
    reset();
}

function stopRecording() {
    if (recorder.mediaRecorder && recorder.mediaRecorder.state !== "inactive") {
        recorder.mediaRecorder.stop(); // -> onstop -> finalize()
    } else {
        cleanupMedia();
        reset();
    }
}

async function startRecording(component, mode) {
    const rtc = component.rtc;
    const channel = rtc.state.channel;
    if (!channel) {
        return;
    }
    recorder.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    recorder.audioCtx.resume().catch(() => {});
    recorder.dest = recorder.audioCtx.createMediaStreamDestination();
    recorder.connected = new Set();
    wireAudio(rtc);

    let stream;
    if (mode === "video") {
        // tab/window/screen picker; tab capture can include tab audio
        const display = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
        recorder.displayStream = display;
        const displayAudio = display.getAudioTracks();
        if (displayAudio.length) {
            try {
                recorder.audioCtx
                    .createMediaStreamSource(new MediaStream(displayAudio))
                    .connect(recorder.dest);
            } catch {
                /* no display audio */
            }
        }
        stream = new MediaStream([
            ...display.getVideoTracks(),
            ...recorder.dest.stream.getAudioTracks(),
        ]);
        // user pressed the browser's own "stop sharing" bar
        display.getVideoTracks()[0].addEventListener("ended", () => stopRecording());
    } else {
        stream = recorder.dest.stream;
    }

    const mimeType =
        mode === "video"
            ? MediaRecorder.isTypeSupported("video/webm;codecs=vp8,opus")
                ? "video/webm;codecs=vp8,opus"
                : "video/webm"
            : MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
              ? "audio/webm;codecs=opus"
              : "audio/webm";
    recorder.mediaRecorder = new MediaRecorder(stream, { mimeType });
    recorder.chunks = [];
    recorder.mediaRecorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size) {
            recorder.chunks.push(ev.data);
        }
    };
    recorder.mediaRecorder.onstop = () => finalize();
    recorder.mediaRecorder.start(1000);
    recorder.active = true;
    recorder.mode = mode;
    recorder.channel = channel;
    recorder.env = component.env;
    recorder.wireInterval = setInterval(() => {
        // call left or switched -> finalize what we have
        if (!rtc.state.channel || rtc.state.channel !== recorder.channel) {
            stopRecording();
            return;
        }
        wireAudio(rtc);
    }, 2000);
    await channel.post(
        mode === "video"
            ? _t("🔴 Началась запись видео этого звонка")
            : _t("🔴 Началась запись звука этого звонка")
    );
}

function makeRecordAction(mode, { inactiveIcon, startLabel, stopLabel, sequence }) {
    return {
        condition: (component) =>
            component.rtc &&
            component.store?.self?.type === "partner" &&
            typeof window.MediaRecorder !== "undefined",
        name: () =>
            recorder.active && recorder.mode === mode ? stopLabel : startLabel,
        isActive: () => recorder.active && recorder.mode === mode,
        inactiveIcon,
        icon: "fa-stop-circle",
        activeClass: "text-danger",
        select: (component) => {
            if (recorder.active) {
                if (recorder.mode === mode) {
                    stopRecording();
                } else {
                    component.env.services.notification?.add(
                        _t("Уже идёт другая запись — сначала остановите её"),
                        { type: "warning" }
                    );
                }
                return;
            }
            startRecording(component, mode).catch((error) => {
                cleanupMedia();
                reset();
                if (error && error.name === "NotAllowedError") {
                    return; // user dismissed the screen picker
                }
                component.env.services.notification?.add(
                    _t("Не удалось начать запись"), { type: "danger" }
                );
            });
        },
        sequence,
    };
}

callActionsRegistry.add(
    "tdb-record-audio",
    makeRecordAction("audio", {
        inactiveIcon: "fa-circle",
        startLabel: _t("Записать звук"),
        stopLabel: _t("Остановить запись звука"),
        sequence: 45,
    })
);
callActionsRegistry.add(
    "tdb-record-video",
    makeRecordAction("video", {
        inactiveIcon: "fa-dot-circle-o",
        startLabel: _t("Записать видео"),
        stopLabel: _t("Остановить запись видео"),
        sequence: 46,
    })
);
