import React, { useRef, useState } from 'react';
import { ArrowRight, Camera, Mic, Sparkles, Square, Upload } from 'lucide-react';
import type { AspectFormat, MediaSource, Project } from '../../types/project';
import { extractWaveformFromBlob } from '../../engine/audioEngine';

interface MediaStepProps {
  project: Project;
  onUpdateMedia: (media: MediaSource, rebuildSegments: boolean) => void;
  onUpdateFormat: (format: AspectFormat) => void;
  onUpdateLanguage: (lang: string) => void;
  onNext: () => void;
}

export const MediaStep: React.FC<MediaStepProps> = ({
  project,
  onUpdateMedia,
  onUpdateFormat,
  onUpdateLanguage,
  onNext,
}) => {
  const [recordingMode, setRecordingMode] = useState<'none' | 'audio' | 'video'>('none');
  const [statusMsg, setStatusMsg] = useState('');
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const liveVideoRef = useRef<HTMLVideoElement | null>(null);

  const handleFile = async (file: File) => {
    setStatusMsg(`Analyzing waveform for ${file.name}...`);
    const url = URL.createObjectURL(file);
    const { durationS, waveform } = await extractWaveformFromBlob(file, 96);
    const kind = file.type.startsWith('video/') ? 'video' : 'audio';
    onUpdateMedia({ name: file.name, kind, url, durationS, waveform }, true);
    setStatusMsg(`Loaded ${file.name} (${durationS.toFixed(1)}s)`);
  };

  const startRecording = async (withVideo: boolean) => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: withVideo,
      });
      streamRef.current = stream;
      if (withVideo && liveVideoRef.current) {
        liveVideoRef.current.srcObject = stream;
        void liveVideoRef.current.play();
      }
      const chunks: Blob[] = [];
      const rec = new MediaRecorder(stream);
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: withVideo ? 'video/webm' : 'audio/webm' });
        const url = URL.createObjectURL(blob);
        const { durationS, waveform } = await extractWaveformFromBlob(blob, 96);
        onUpdateMedia(
          {
            name: withVideo ? 'facecam-recording.webm' : 'voice-recording.webm',
            kind: withVideo ? 'video' : 'audio',
            url,
            durationS,
            waveform,
          },
          true,
        );
        setStatusMsg(`Recorded ${durationS.toFixed(1)}s clip`);
        setRecordingMode('none');
      };
      recorderRef.current = rec;
      rec.start();
      setRecordingMode(withVideo ? 'video' : 'audio');
      setStatusMsg(withVideo ? 'Recording camera + mic...' : 'Recording microphone...');
    } catch (err) {
      setStatusMsg(
        err instanceof Error ? `Mic/camera permission denied: ${err.message}` : 'Capture blocked',
      );
    }
  };

  const stopRecording = () => {
    recorderRef.current?.stop();
  };

  return (
    <div style={{ maxWidth: 1000, width: '100%', margin: '28px auto', padding: '0 20px', display: 'grid', gap: 18 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <p className="eyebrow">Step 2 · Voice &amp; Video Source</p>
          <h2 style={{ fontSize: 22, marginTop: 4 }}>Drop your file, record, or go all-animation</h2>
        </div>
        <button type="button" className="btn p" onClick={onNext}>
          Next: Cut takes <ArrowRight size={15} />
        </button>
      </div>

      <div className="media-layout" style={{ margin: 0, padding: 0 }}>
        <label className="dropzone">
          <Upload size={26} style={{ margin: '0 auto 10px', color: 'var(--accent)' }} />
          <p style={{ fontWeight: 500 }}>Upload video or voice-over</p>
          <p style={{ fontSize: 13, color: 'var(--mute)', marginTop: 6 }}>
            MP4, WebM, MOV, WAV, MP3 · Stays 100% local in your browser
          </p>
          <input
            type="file"
            accept="video/*,audio/*"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleFile(f);
            }}
          />
        </label>

        <div className="panel" style={{ display: 'grid', gap: 12 }}>
          <p style={{ fontWeight: 500 }}>Record directly in browser</p>
          {recordingMode === 'video' && (
            <video
              ref={liveVideoRef}
              muted
              playsInline
              style={{ width: '100%', maxHeight: 160, borderRadius: 10, background: '#000' }}
            />
          )}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {recordingMode === 'none' ? (
              <>
                <button type="button" className="btn" onClick={() => void startRecording(false)}>
                  <Mic size={15} /> Record voice only
                </button>
                <button type="button" className="btn" onClick={() => void startRecording(true)}>
                  <Camera size={15} /> Record face cam
                </button>
              </>
            ) : (
              <button type="button" className="btn danger" onClick={stopRecording}>
                <Square size={14} /> Stop recording
              </button>
            )}
          </div>
          {statusMsg && <p style={{ fontSize: 13, color: 'var(--ok-soft)' }}>{statusMsg}</p>}
        </div>
      </div>

      <div className="panel" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}>
        <div className="field">
          <label>Aspect format</label>
          <select
            className="select"
            value={project.format}
            onChange={(e) => onUpdateFormat(e.target.value as AspectFormat)}
          >
            <option value="16:9">16:9 Landscape (YouTube / Desktop)</option>
            <option value="9:16">9:16 Vertical (Shorts / Reels / TikTok)</option>
            <option value="1:1">1:1 Square (Social Feed)</option>
          </select>
        </div>

        <div className="field">
          <label>Spoken language</label>
          <select
            className="select"
            value={project.language}
            onChange={(e) => onUpdateLanguage(e.target.value)}
          >
            <option value="en">English</option>
            <option value="fr">Français</option>
            <option value="ar">العربية (Arabic RTL)</option>
            <option value="es">Español</option>
            <option value="de">Deutsch</option>
            <option value="ja">日本語</option>
          </select>
        </div>

        <div className="field">
          <label>Active source</label>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', borderRadius: 10, background: 'var(--s1)', border: '1px solid var(--line)' }}>
            <span className="mono" style={{ fontSize: 13 }}>
              {project.media.name} · {project.media.durationS.toFixed(1)}s
            </span>
            <Sparkles size={14} style={{ color: 'var(--accent)' }} />
          </div>
        </div>
      </div>
    </div>
  );
};
