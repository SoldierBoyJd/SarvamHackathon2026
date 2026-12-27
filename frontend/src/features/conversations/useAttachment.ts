import { useEffect, useRef, useState } from 'react';
import type { MessageAttachment } from '@/types/domain';
import { useToastStore } from '@/components/feedback/Toast';

// Leave room in the API envelope for encryption, base64 encoding and the caption.
const MAX_BYTES = 30000;

export function useAttachment(thread: string) {
  const [attachment, setAttachment] = useState<MessageAttachment>();
  const [recording, setRecording] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const generation = useRef(0);
  const warn = (message: string) => useToastStore.getState().pushToast(message, 'warning');

  useEffect(() => {
    setAttachment(undefined);
    setRecording(false);
    return () => {
      generation.current++;
      const current = recorder.current;
      if (current?.state === 'recording') current.stop();
      current?.stream.getTracks().forEach(track => track.stop());
      recorder.current = null;
    };
  }, [thread]);

  async function choose(file?: File) {
    if (!file) return;
    const token = ++generation.current;
    try {
      const image = await createImageBitmap(file);
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 800 / Math.max(image.width, image.height));
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
      image.close();
      for (const quality of [.9, .75, .6, .45, .3]) {
        const url = canvas.toDataURL('image/jpeg', quality);
        if (url.length < MAX_BYTES * 4 / 3) {
          if (token === generation.current) setAttachment({ id: crypto.randomUUID(), type: 'photo', url });
          return;
        }
      }
      warn('Choose a smaller image for this message.');
    } catch { warn('Could not open that photo. Try a JPEG or PNG.'); }
  }

  async function record() {
    if (recorder.current?.state === 'recording') { recorder.current.stop(); return; }
    const token = ++generation.current;
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (token !== generation.current) { stream.getTracks().forEach(t => t.stop()); return; }
      const source = new MediaRecorder(stream, { audioBitsPerSecond: 16000 });
      const chunks: Blob[] = [];
      recorder.current = source;
      source.ondataavailable = event => chunks.push(event.data);
      const timer = window.setTimeout(() => { if (source.state === 'recording') source.stop(); }, 9000);
      source.onstop = () => {
        window.clearTimeout(timer);
        source.stream.getTracks().forEach(t => t.stop());
        if (token !== generation.current) return;
        setRecording(false);
        const clip = new Blob(chunks, { type: source.mimeType.split(';')[0] });
        if (!clip.size || clip.size > MAX_BYTES) return warn('Try a shorter voice note.');
        const reader = new FileReader();
        reader.onload = () => {
          if (token === generation.current) setAttachment({ id: crypto.randomUUID(), type: 'voice', url: String(reader.result) });
        };
        reader.readAsDataURL(clip);
      };
      source.start();
      setRecording(true);
    } catch {
      stream?.getTracks().forEach(t => t.stop());
      warn('Cannot record audio. Check microphone permission.');
    }
  }
  return { attachment, setAttachment, recording, record, picker, choose };
}
