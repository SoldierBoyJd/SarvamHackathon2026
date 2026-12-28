export async function pcm16(file: Blob) {
  if (file.size > 12 * 1024 * 1024) throw new Error('Choose an audio file smaller than 12 MB.');
  const decoder = new OfflineAudioContext(1, 1, 16000);
  const audio = await decoder.decodeAudioData(await file.arrayBuffer());
  if (audio.duration > 30) throw new Error('Choose a recording up to 30 seconds long.');
  const channels = Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i));
  const bytes = new Uint8Array(audio.length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < audio.length; i++) {
    const sample = channels.reduce((sum, channel) => sum + channel[i], 0) / channels.length;
    view.setInt16(i * 2, Math.round(Math.min(1, Math.max(-1, sample)) * 32767), true);
  }
  let data = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    data += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(data);
}
